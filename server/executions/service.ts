import { randomUUID } from "node:crypto";
import type { ExecutionIssue, ExecutionPayload, ExecutionPlan, WorkflowExecution, WorkflowExecutionStep } from "@flowforge/common";
import { aiRuntimeFor } from "../ai-runtime/nodeRuntime";
import { RuntimeEventCollector } from "../ai-runtime/events";
import { StructuredOutputValidationError } from "../ai-runtime/structuredOutput";
import type { ExecutionMemory, RuntimeEventSink as RuntimeEventSinkContract, RuntimeVariables } from "../ai-runtime/types";
import { createRuntimeVariables } from "../ai-runtime/variables";
import { intelligenceRuntimeFor, IntelligenceRuntimeError } from "../intelligence-runtime/runtime";
import { createExecutionPlan } from "./planner";
import { type ExecutionRepository, executionRepository } from "./repository";
import { WorkflowService } from "../workflows/service";
import { CredentialReferenceService } from "../credentials/service";
import { AiProviderSettingsService, AiProviderUsageService } from "../ai-providers/service";
import { recordProviderMetric } from "../foundation/observability";
import { PROVIDER_FALLBACK_ENABLED, providerRegistry } from "../ai-runtime/providerRegistry";
import type { ProviderCapability } from "../ai-runtime/providerContracts";

export class ExecutionNotFoundError extends Error { constructor(id: string) { super(`Execution '${id}' was not found`); this.name = "ExecutionNotFoundError"; } }
export class ExecutionValidationError extends Error { constructor(public readonly issues: readonly ExecutionIssue[]) { super("Workflow cannot be dry-run"); this.name = "ExecutionValidationError"; } }

function now() { return new Date().toISOString(); }
function branchSkipReason(workflowEdges: readonly { source: string; target: string; metadata?: Readonly<Record<string, unknown>> }[], nodes: ReadonlyMap<string, { type: string }>, completed: ReadonlyMap<string, WorkflowExecutionStep>, nodeId: string): ExecutionIssue | undefined {
  for (const edge of workflowEdges.filter(value => value.target === nodeId)) {
    const source = nodes.get(edge.source); if (source?.type !== "logic.decision" && source?.type !== "logic.switch") continue;
    const branch = typeof edge.metadata?.branch === "string" ? edge.metadata.branch : undefined; if (!branch) continue;
    const selected = completed.get(edge.source)?.output?.branch; if (typeof selected === "string" && selected !== branch) return { code: "BRANCH_NOT_SELECTED", message: `Branch '${branch}' was not selected during the dry run`, nodeId };
  }
  return undefined;
}
function dryRunNode(type: string, configuration: Readonly<Record<string, unknown>>, input: ExecutionPayload): Pick<WorkflowExecutionStep, "status" | "output" | "error"> {
  if (configuration.simulateFailure === true) return { status: "failed", error: { code: "DRY_RUN_SIMULATED_FAILURE", message: "This node was configured to fail during a safe dry run" } };
  if (type === "trigger.manual" || type === "logic.start") return { status: "succeeded", output: { ...input, started: true, nodeType: type } };
  if (type === "transform.data") return { status: "succeeded", output: { ...input, transformed: true, mapping: configuration.mapping } };
  if (type === "logic.condition") return { status: "succeeded", output: { ...input, condition: configuration.expression, result: !String(configuration.expression).toLowerCase().includes("false") } };
  return { status: "skipped", error: { code: "NODE_DRY_RUN_UNSUPPORTED", message: "Node type does not have a Phase 3 dry-run executor" } };
}

export class ExecutionService {
  constructor(private readonly workflows = new WorkflowService(), private readonly executions: ExecutionRepository = executionRepository, private readonly credentialReferences = new CredentialReferenceService(), private readonly aiProviderSettings = new AiProviderSettingsService(), private readonly aiProviderUsage = new AiProviderUsageService()) {}
  private async workspaceProviderSelection(workspaceId: string, node: { type: string; configuration: Readonly<Record<string, unknown>> }) { if (node.type !== "ai.llm" || node.configuration.provider !== "workspace") return undefined; const settings = await this.aiProviderSettings.get(workspaceId); return { providerId: settings.defaultProvider, modelId: settings.defaultModel, ...(settings.credentialReferenceId ? { credentialReferenceId: settings.credentialReferenceId } : {}) }; }
  private async workspaceProviderErrors(workspaceId: string, nodes: readonly { id: string; type: string; configuration: Readonly<Record<string, unknown>> }[]): Promise<ExecutionIssue[]> { const managedNodes = nodes.filter(node => node.type === "ai.llm" && node.configuration.provider === "workspace"); if (!managedNodes.length) return []; const settings = await this.aiProviderSettings.get(workspaceId); const descriptor = providerRegistry.descriptor(settings.defaultProvider); const model = providerRegistry.model(settings.defaultProvider, settings.defaultModel); const errors: ExecutionIssue[] = []; for (const node of managedNodes) { const required: ProviderCapability[] = ["chat", "streaming"]; if (node.configuration.structuredOutputEnabled === true) required.push("structured_output"); for (const issue of providerRegistry.validate({ providerId: settings.defaultProvider, modelId: settings.defaultModel }, required)) errors.push({ code: issue.code, message: issue.message, nodeId: node.id }); if (descriptor?.secretRequired && !settings.credentialReferenceId) errors.push({ code: "AI_PROVIDER_CREDENTIAL_REFERENCE_REQUIRED", message: "Workspace provider policy requires an approved credential reference", nodeId: node.id }); else if (descriptor?.secretRequired && settings.credentialReferenceId && !await this.credentialReferences.approvedReference(workspaceId, settings.credentialReferenceId)) errors.push({ code: "AI_PROVIDER_CREDENTIAL_REFERENCE_REVOKED", message: "Workspace provider credential reference is not approved", nodeId: node.id }); const maxTokens = typeof node.configuration.maxTokens === "number" ? node.configuration.maxTokens : Number(node.configuration.maxTokens); if (model?.maxOutputTokens && Number.isFinite(maxTokens) && maxTokens > model.maxOutputTokens) errors.push({ code: "AI_PROVIDER_MAX_TOKENS_EXCEEDED", message: `Node max tokens exceeds the ${model.label} policy limit`, nodeId: node.id }); } return errors; }
  private async planForWorkspace(workspaceId: string, workflow: Awaited<ReturnType<WorkflowService["get"]>>): Promise<ExecutionPlan> {
    const plan = createExecutionPlan(workflow);
    const [credentialErrors, providerErrors] = await Promise.all([this.credentialReferences.validateHttpReferences(workspaceId, workflow.nodes), this.workspaceProviderErrors(workspaceId, workflow.nodes)]);
    const errors = [...credentialErrors, ...providerErrors]; if (!errors.length) return plan;
    return { ...plan, orderedSteps: [], validation: { ...plan.validation, valid: false, errors: [...plan.validation.errors, ...errors] } };
  }
  async validate(workspaceId: string, workflowId: string) { return (await this.planForWorkspace(workspaceId, await this.workflows.get(workspaceId, workflowId))).validation; }
  async plan(workspaceId: string, workflowId: string) { return this.planForWorkspace(workspaceId, await this.workflows.get(workspaceId, workflowId)); }
  async get(workspaceId: string, id: string) { const execution = await this.executions.findExecution(id); if (!execution) throw new ExecutionNotFoundError(id); await this.workflows.get(workspaceId, execution.workflowId); return execution; }
  async workflowSnapshot(workspaceId: string, id: string): Promise<ExecutionPayload> { return (await this.workflows.get(workspaceId, id)) as unknown as ExecutionPayload; }
  async history(workspaceId: string, workflowId: string) { await this.workflows.get(workspaceId, workflowId); return this.executions.listExecutions(workflowId); }
  async steps(workspaceId: string, id: string) { await this.get(workspaceId, id); return this.executions.listSteps(id); }
  async dryRun(workspaceId: string, workflowId: string, input: ExecutionPayload = {}, observer?: RuntimeEventSinkContract) { return this.run(workspaceId, workflowId, input, true, observer); }
  async liveRun(workspaceId: string, workflowId: string, input: ExecutionPayload = {}, observer?: RuntimeEventSinkContract) { return this.run(workspaceId, workflowId, input, false, observer); }
  async runPersisted(workspaceId: string, execution: WorkflowExecution, observer?: RuntimeEventSinkContract, shouldCancel?: () => Promise<boolean>) { return this.run(workspaceId, execution.workflowId, execution.input ?? {}, false, observer, execution, shouldCancel); }
  private async run(workspaceId: string, workflowId: string, input: ExecutionPayload, dryRun: boolean, observer?: RuntimeEventSinkContract, persisted?: WorkflowExecution, shouldCancel?: () => Promise<boolean>) {
    const storedSnapshot = persisted?.workflowSnapshot;
    const workflow = storedSnapshot && Array.isArray(storedSnapshot.nodes) && Array.isArray(storedSnapshot.edges)
      ? storedSnapshot as unknown as Awaited<ReturnType<WorkflowService["get"]>>
      : await this.workflows.get(workspaceId, workflowId);
    const plan = await this.planForWorkspace(workspaceId, workflow);
    if (!plan.validation.valid) throw new ExecutionValidationError(plan.validation.errors);
    const createdAt = now();
    let execution: WorkflowExecution = persisted ?? { id: randomUUID(), workflowId, workflowVersion: workflow.schemaVersion, status: "queued", input, createdAt };
    if (!persisted) { await this.executions.createExecution(execution); execution = { ...execution, status: "running", startedAt: now() }; await this.executions.updateExecution(execution); }
    const runtimeEvents = new RuntimeEventCollector(observer);
    runtimeEvents.emit({ type: "ExecutionStarted", executionId: execution.id, at: now(), data: { workflowId, dryRun } });
    const nodes = new Map(workflow.nodes.map(node => [node.id, node]));
    const completed = new Map<string, WorkflowExecutionStep>();
    const steps: WorkflowExecutionStep[] = [];
    let runtimeVariables: RuntimeVariables = createRuntimeVariables(input, { workflow: { id: workflow.id, name: workflow.name } });
    let runtimeMemory: ExecutionMemory = { nodeResults: {} };
    let cancelled = false;
    for (const planned of plan.orderedSteps) {
      if (shouldCancel && await shouldCancel()) { cancelled = true; break; }
      const node = nodes.get(planned.nodeId)!;
      const startedAt = now();
      let step: WorkflowExecutionStep = { id: randomUUID(), executionId: execution.id, nodeId: node.id, nodeType: node.type, status: "running", sequence: planned.sequence, input: { ...input, runtimeVariables }, startedAt };
      await this.executions.createStep(step);
      const branchSkipped = branchSkipReason(workflow.edges, nodes, completed, node.id);
      if (branchSkipped) {
        step = { ...step, status: "skipped", completedAt: now(), durationMs: 0, error: branchSkipped };
      } else if (planned.dependencies.some(id => completed.get(id)?.status === "failed") && node.type !== "flow.retry") {
        step = { ...step, status: "skipped", completedAt: now(), durationMs: 0, error: { code: "DEPENDENCY_FAILED", message: "A dependency failed during dry run", nodeId: node.id } };
      } else {
        const runtime = aiRuntimeFor(node.type) ?? intelligenceRuntimeFor(node.type);
        if (runtime) {
          let providerSelection: Awaited<ReturnType<ExecutionService["workspaceProviderSelection"]>>;
          try {
            providerSelection = await this.workspaceProviderSelection(workspaceId, node); if (!dryRun && node.type === "ai.llm" && providerSelection) { const settings = await this.aiProviderSettings.get(workspaceId); const model = providerRegistry.model(providerSelection.providerId, providerSelection.modelId); const maxTokens = typeof node.configuration.maxTokens === "number" ? node.configuration.maxTokens : Number(node.configuration.maxTokens) || settings.maxTokens; const promptCharacters = String(node.configuration.systemPrompt ?? "").length + String(node.configuration.userPrompt ?? "").length; const promptTokens = Math.max(1, Math.ceil(promptCharacters / 4)); const completionTokens = Math.max(1, Math.trunc(maxTokens)); const estimatedCostMicros = model ? Math.round((promptTokens * model.inputCostMicrosPerMillion + completionTokens * model.outputCostMicrosPerMillion) / 1_000_000) : 0; await this.aiProviderUsage.assertWithinRateLimit(workspaceId, settings); await this.aiProviderUsage.assertWithinQuota(workspaceId, settings, { totalTokens: promptTokens + completionTokens, estimatedCostMicros }); }
            const runtimeInput = () => ({ executionId: execution.id, workflowId: workflow.id, workspaceId, dryRun, variables: runtimeVariables, memory: runtimeMemory, node, sequence: planned.sequence, ...(providerSelection ? { providerSelection } : {}), events: runtimeEvents });
            let result: any;
            let usedFallback = false;
            const providerCallStartedAt = Date.now();
            try { result = await (dryRun ? runtime.dryRun.bind(runtime) : runtime.execute.bind(runtime))(runtimeInput()); if (!dryRun && node.type === "ai.llm") recordProviderMetric(providerSelection?.providerId ?? "other", "succeeded", result.metadata.simulatedLatencyMs ?? Date.now() - providerCallStartedAt); }
            catch (sourceError) {
              if (!dryRun && node.type === "ai.llm") recordProviderMetric(providerSelection?.providerId ?? "other", "failed", Date.now() - providerCallStartedAt);
              const sourceCode = (sourceError as { code?: string } | undefined)?.code;
              const transient = new Set(["AI_PROVIDER_RATE_LIMIT", "AI_PROVIDER_TIMEOUT", "AI_PROVIDER_UNAVAILABLE", "AI_PROVIDER_NETWORK", "AI_PROVIDER_INTERNAL"]);
              const settings = !dryRun && node.type === "ai.llm" ? await this.aiProviderSettings.get(workspaceId) : undefined;
              const governance = settings ? await this.aiProviderUsage.governance(workspaceId, settings) : undefined;
              if (!PROVIDER_FALLBACK_ENABLED || !settings || !providerSelection || !transient.has(sourceCode ?? "") || !settings.fallbackProvider || !settings.fallbackModel || settings.fallbackProvider === providerSelection.providerId || governance?.fallback.state !== "ready") { runtimeEvents.emit({ type: "ProviderFallbackBlocked", executionId: execution.id, nodeId: node.id, sequence: planned.sequence, at: now(), data: { sourceProvider: providerSelection?.providerId ?? "unknown", sourceCode: sourceCode ?? "AI_RUNTIME_FAILED", fallbackProvider: settings?.fallbackProvider ?? "unconfigured", fallbackIndex: 1 } }); throw sourceError; }
              const failedProvider = providerSelection.providerId; const failedModel = providerSelection.modelId;
              runtimeEvents.emit({ type: "ProviderFallbackStarted", executionId: execution.id, nodeId: node.id, sequence: planned.sequence, at: now(), data: { sourceProvider: failedProvider, sourceCode: sourceCode ?? "AI_RUNTIME_FAILED", fallbackProvider: settings.fallbackProvider, fallbackModel: settings.fallbackModel, fallbackIndex: 1 } });
              providerSelection = { providerId: settings.fallbackProvider, modelId: settings.fallbackModel, ...(settings.credentialReferenceId ? { credentialReferenceId: settings.credentialReferenceId } : {}) };
              usedFallback = true;
              await this.aiProviderUsage.record({ workspaceId, workflowId: workflow.id, executionId: execution.id, nodeId: node.id, providerId: failedProvider, modelId: failedModel, status: "failed", promptTokens: 0, completionTokens: 0, totalTokens: 0, estimatedCostMicros: 0, durationMs: 0, retryCount: 0, fallbackIndex: 0, errorCode: sourceCode });
              const fallbackStartedAt = Date.now();
              result = await runtime.execute(runtimeInput());
              recordProviderMetric(providerSelection.providerId, "succeeded", result.metadata.simulatedLatencyMs ?? Date.now() - fallbackStartedAt);
              runtimeEvents.emit({ type: "ProviderFallbackCompleted", executionId: execution.id, nodeId: node.id, sequence: planned.sequence, at: now(), data: { provider: providerSelection.providerId, model: providerSelection.modelId, fallbackIndex: 1 } });
            }
            const output = runtime.serialize(result);
            runtimeVariables = result.variables;
            runtimeMemory = { nodeResults: { ...runtimeMemory.nodeResults, [node.id]: output } };
            step = { ...step, status: "succeeded", output, completedAt: now(), durationMs: result.metadata.simulatedLatencyMs ?? 0 };
            if (!dryRun && node.type === "ai.llm") { const providerId = providerSelection?.providerId ?? result.metadata.provider ?? "unknown"; const modelId = providerSelection?.modelId ?? result.metadata.model ?? "unknown"; const model = providerRegistry.model(providerId, modelId); const promptTokens = result.metadata.estimatedInputTokens ?? 0; const completionTokens = result.metadata.estimatedOutputTokens ?? 0; const fallbackIndex = usedFallback ? 1 : 0; await this.aiProviderUsage.record({ workspaceId, workflowId: workflow.id, executionId: execution.id, nodeId: node.id, providerId, modelId, status: "succeeded", promptTokens, completionTokens, totalTokens: promptTokens + completionTokens, estimatedCostMicros: model ? Math.round((promptTokens * model.inputCostMicrosPerMillion + completionTokens * model.outputCostMicrosPerMillion) / 1_000_000) : 0, durationMs: step.durationMs ?? 0, retryCount: fallbackIndex, fallbackIndex }); }
          } catch (error) {
            const known = error instanceof Error ? error : undefined;
            const structuredOutput = error instanceof StructuredOutputValidationError ? { runtime: { structuredOutput: { enabled: true, schema: error.schema, valid: false, errors: error.errors, receivedOutput: error.receivedOutput } } } : undefined;
            const errorCode = error instanceof StructuredOutputValidationError ? "AI_STRUCTURED_OUTPUT_INVALID" : error instanceof IntelligenceRuntimeError ? error.code : (known as { code?: string } | undefined)?.code ?? "AI_RUNTIME_FAILED"; step = { ...step, status: "failed", ...(structuredOutput ? { output: structuredOutput } : {}), completedAt: now(), durationMs: 0, error: { code: errorCode, message: known?.message ?? `AI runtime failed during ${dryRun ? "safe dry run" : "provider execution"}`, nodeId: node.id } };
            if (!dryRun && node.type === "ai.llm") { const providerId = providerSelection?.providerId ?? "unknown"; const modelId = providerSelection?.modelId ?? "unknown"; await this.aiProviderUsage.record({ workspaceId, workflowId: workflow.id, executionId: execution.id, nodeId: node.id, providerId, modelId, status: "failed", promptTokens: 0, completionTokens: 0, totalTokens: 0, estimatedCostMicros: 0, durationMs: 0, retryCount: 0, fallbackIndex: 0, errorCode }); }
          }
        } else {
          const outcome = dryRunNode(node.type, node.configuration, input);
          step = { ...step, ...outcome, completedAt: now(), durationMs: 0 };
        }
      }
      await this.executions.updateStep(step);
      steps.push(step); completed.set(node.id, step);
    }
    const failed = steps.find(step => step.status === "failed");
    const output: ExecutionPayload = { dryRun, nodeResults: steps.map(step => ({ nodeId: step.nodeId, status: step.status, ...(step.output ? { output: step.output } : {}) })) };
    execution = { ...execution, status: cancelled ? "cancelled" : failed ? "failed" : "succeeded", output, ...(failed?.error ? { error: failed.error } : {}), completedAt: now() };
    if (!persisted) await this.executions.updateExecution(execution);
    runtimeEvents.emit({ type: cancelled ? "ExecutionCancelled" : failed ? "ExecutionFailed" : "ExecutionCompleted", executionId: execution.id, at: now(), data: { status: execution.status, durationMs: Math.max(0, new Date(execution.completedAt!).getTime() - new Date(execution.startedAt ?? createdAt).getTime()) } });
    return { execution, steps, plan, events: runtimeEvents.snapshot() };
  }
}
