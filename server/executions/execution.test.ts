import type { CanonicalWorkflowDefinition, WorkflowExecution, WorkflowExecutionStep } from "@flowforge/common";
import { describe, expect, it } from "vitest";
import { createExecutionPlan } from "./planner";
import type { ExecutionRepository } from "./repository";
import { ExecutionService } from "./service";
import { validateWorkflowForExecution } from "./validator";
import type { WorkflowRepository } from "../workflows/repository";
import { WorkflowService } from "../workflows/service";
import { AiProviderUsageService } from "../ai-providers/service";
import type { AiProviderUsageRepository } from "../ai-providers/repository";
import { ANTHROPIC_FALLBACK_ENABLED, ANTHROPIC_HAIKU_4_5_MODEL } from "../ai-runtime/providerRegistry";

const workspaceId = "workspace-test";

function workflow(overrides: Partial<CanonicalWorkflowDefinition> = {}): CanonicalWorkflowDefinition {
  return {
    id: "workflow-1", name: "Plan fixture", schemaVersion: "1.0", createdAt: "2026-08-25T00:00:00.000Z", updatedAt: "2026-08-25T00:00:00.000Z",
    nodes: [
      { id: "a", type: "trigger.manual", category: "trigger", position: { x: 0, y: 0 }, configuration: {} },
      { id: "b", type: "transform.data", category: "data", position: { x: 200, y: 0 }, configuration: { mapping: "email to recipient" } },
      { id: "c", type: "logic.condition", category: "logic", position: { x: 400, y: 0 }, configuration: { expression: "priority equals high" } },
    ],
    edges: [{ id: "a-b", source: "a", target: "b" }, { id: "b-c", source: "b", target: "c" }],
    ...overrides,
  };
}

function memoryWorkflows(current: CanonicalWorkflowDefinition): WorkflowRepository {
  const values = new Map([[current.id, current]]);
  return { list: async space => space === workspaceId ? Array.from(values.values()) : [], findById: async (space, id) => space === workspaceId ? values.get(id) : undefined, create: async (space, value) => (space !== workspaceId ? Promise.reject(new Error("unexpected workspace")) : (values.set(value.id, value), value)), replace: async (space, value) => space === workspaceId ? (values.set(value.id, value), value) : undefined, remove: async (space, id) => space === workspaceId && values.delete(id) };
}

function memoryExecutions(): ExecutionRepository {
  const executions = new Map<string, WorkflowExecution>();
  const steps = new Map<string, WorkflowExecutionStep>();
  return {
    createExecution: async execution => (executions.set(execution.id, execution), execution), updateExecution: async execution => (executions.set(execution.id, execution), execution), findExecution: async id => executions.get(id), listExecutions: async workflowId => Array.from(executions.values()).filter(value => value.workflowId === workflowId), createStep: async step => (steps.set(step.id, step), step), updateStep: async step => (steps.set(step.id, step), step), listSteps: async executionId => Array.from(steps.values()).filter(value => value.executionId === executionId).sort((a, b) => a.sequence - b.sequence),
  };
}

describe("Phase 3 execution validation", () => {
  it("accepts a structurally valid recognized DAG", () => {
    expect(validateWorkflowForExecution(workflow())).toMatchObject({ valid: true, errors: [] });
  });

  it("reports missing references, duplicate nodes, and unrecognized types", () => {
    const invalid = workflow({ nodes: [{ id: "a", type: "unknown.node", category: "logic", position: { x: 0, y: 0 }, configuration: {} }, { id: "a", type: "trigger.manual", category: "trigger", position: { x: 0, y: 0 }, configuration: {} }], edges: [{ id: "dangling", source: "a", target: "missing" }] });
    const result = validateWorkflowForExecution(invalid);
    expect(result.valid).toBe(false);
    expect(result.errors.map(error => error.code)).toEqual(expect.arrayContaining(["NODE_ID_DUPLICATE", "NODE_TYPE_UNRECOGNIZED", "EDGE_TARGET_MISSING"]));
  });

  it("detects malformed and circular immutable variable definitions before dry-run planning", () => {
    const invalidVariables = workflow({ nodes: [
      { id: "first", type: "ai.variable", category: "ai", position: { x: 0, y: 0 }, configuration: { name: "first", valueType: "string", value: "{{second}}" } },
      { id: "second", type: "ai.variable", category: "ai", position: { x: 100, y: 0 }, configuration: { name: "second", valueType: "string", value: "{{first}}" } },
      { id: "broken", type: "ai.variable", category: "ai", position: { x: 200, y: 0 }, configuration: { name: "broken", valueType: "string", value: "{{unfinished" } },
    ], edges: [] });
    expect(validateWorkflowForExecution(invalidVariables).errors.map(error => error.code)).toEqual(expect.arrayContaining(["AI_VARIABLE_CIRCULAR", "AI_VARIABLE_TEMPLATE_INVALID"]));
  });

  it("validates declared Decision and Switch branch outputs against outgoing branch-edge metadata", () => {
    const branchGraph = workflow({ nodes: [
      { id: "decision", type: "logic.decision", category: "logic", position: { x: 0, y: 0 }, configuration: { leftExpression: "customer.tier", operator: "equals", rightExpression: "gold", defaultBranch: "default", branches: JSON.stringify([{ name: "priority", operator: "equals", rightExpression: "gold" }]) } },
      { id: "priority", type: "logic.start", category: "logic", position: { x: 100, y: 0 }, configuration: {} }, { id: "unknown", type: "logic.start", category: "logic", position: { x: 100, y: 100 }, configuration: {} },
    ], edges: [{ id: "decision-priority", source: "decision", target: "priority", metadata: { branch: "priority" } }, { id: "decision-unknown", source: "decision", target: "unknown", metadata: { branch: "missing" } }] });
    const result = validateWorkflowForExecution(branchGraph);
    expect(result.errors).toEqual(expect.arrayContaining([expect.objectContaining({ code: "BRANCH_EDGE_UNKNOWN", edgeId: "decision-unknown" })]));
    expect(result.warnings).toEqual(expect.arrayContaining([expect.objectContaining({ code: "BRANCH_OUTPUT_UNMAPPED", nodeId: "decision" })]));
  });

  it("detects cycles deterministically", () => {
    const cyclic = workflow({ edges: [{ id: "a-b", source: "a", target: "b" }, { id: "b-c", source: "b", target: "c" }, { id: "c-a", source: "c", target: "a" }] });
    expect(validateWorkflowForExecution(cyclic).errors).toEqual(expect.arrayContaining([expect.objectContaining({ code: "WORKFLOW_CYCLE" })]));
    expect(createExecutionPlan(cyclic).orderedSteps).toEqual([]);
  });
});

describe("Phase 3 deterministic planner", () => {
  it("orders linear, branching, and merging graphs by dependency and node id", () => {
    expect(createExecutionPlan(workflow()).orderedSteps.map(step => step.nodeId)).toEqual(["a", "b", "c"]);
    const branch = workflow({ nodes: [
      { id: "a", type: "trigger.manual", category: "trigger", position: { x: 0, y: 0 }, configuration: {} },
      { id: "b", type: "logic.start", category: "logic", position: { x: 0, y: 1 }, configuration: {} },
      { id: "c", type: "transform.data", category: "data", position: { x: 1, y: 0 }, configuration: { mapping: "x" } },
    ], edges: [{ id: "a-c", source: "a", target: "c" }, { id: "b-c", source: "b", target: "c" }] });
    const plan = createExecutionPlan(branch);
    expect(plan.orderedSteps.map(step => step.nodeId)).toEqual(["a", "b", "c"]);
    expect(plan.orderedSteps[2]?.dependencies).toEqual(["a", "b"]);
  });
});

describe("Phase 3 dry run", () => {
  it("persists successful deterministic node steps and final output", async () => {
    const service = new ExecutionService(new WorkflowService(memoryWorkflows(workflow())), memoryExecutions());
    const result = await service.dryRun(workspaceId, "workflow-1", { customer: "Ada" });
    expect(result.execution.status).toBe("succeeded");
    expect(result.steps.map(step => step.status)).toEqual(["succeeded", "succeeded", "succeeded"]);
    expect(result.execution.output).toMatchObject({ dryRun: true });
    await expect(service.steps(workspaceId, result.execution.id)).resolves.toHaveLength(3);
  });

  it("marks unsupported placeholders skipped and simulated failures failed", async () => {
    const placeholder = workflow({ nodes: [{ id: "placeholder", type: "http.placeholder", category: "integration", position: { x: 0, y: 0 }, configuration: { label: "Preview only" } }], edges: [] });
    const placeholderRun = await new ExecutionService(new WorkflowService(memoryWorkflows(placeholder)), memoryExecutions()).dryRun(workspaceId, "workflow-1");
    expect(placeholderRun.execution.status).toBe("succeeded");
    expect(placeholderRun.steps[0]).toMatchObject({ status: "skipped", error: { code: "NODE_DRY_RUN_UNSUPPORTED" } });

    const failing = workflow({ nodes: [{ id: "failure", type: "transform.data", category: "data", position: { x: 0, y: 0 }, configuration: { mapping: "x", simulateFailure: true } }], edges: [] });
    const failedRun = await new ExecutionService(new WorkflowService(memoryWorkflows(failing)), memoryExecutions()).dryRun(workspaceId, "workflow-1");
    expect(failedRun.execution).toMatchObject({ status: "failed", error: { code: "DRY_RUN_SIMULATED_FAILURE" } });
  });

  it("executes a variable-to-prompt-to-LLM DAG through the deterministic runtime and persists debug output", async () => {
    const aiWorkflow = workflow({ nodes: [
      { id: "variable", type: "ai.variable", category: "ai", position: { x: 0, y: 0 }, configuration: { name: "greeting", valueType: "string", value: "Hello {{customer.name}}" } },
      { id: "prompt", type: "ai.prompt", category: "ai", position: { x: 200, y: 0 }, configuration: { systemPrompt: "Support assistant", userPrompt: "{{greeting}}. Order total {{order.total}}" } },
      { id: "llm", type: "ai.llm", category: "ai", position: { x: 400, y: 0 }, configuration: { provider: "mock", model: "mock-deterministic-v1", temperature: 0, maxTokens: 64, timeoutMs: 5000, systemPrompt: "Support assistant", userPrompt: "{{previous.output.renderedPrompt.userPrompt}}" } },
    ], edges: [{ id: "variable-prompt", source: "variable", target: "prompt" }, { id: "prompt-llm", source: "prompt", target: "llm" }] });
    const service = new ExecutionService(new WorkflowService(memoryWorkflows(aiWorkflow)), memoryExecutions());
    const validation = await service.validate(workspaceId, "workflow-1");
    const plan = await service.plan(workspaceId, "workflow-1");
    const result = await service.dryRun(workspaceId, "workflow-1", { customer: { name: "Ada" }, order: { total: 24 } });
    expect(validation.valid).toBe(true); expect(plan.orderedSteps.map(step => step.nodeType)).toEqual(["ai.variable", "ai.prompt", "ai.llm"]);
    expect(result.execution.status).toBe("succeeded");
    expect(result.steps[0]?.output).toMatchObject({ value: "Hello Ada", runtime: { variables: { greeting: "Hello Ada" } } });
    expect(result.steps[1]?.output).toMatchObject({ renderedPrompt: { userPrompt: "Hello Ada. Order total 24" } });
    expect(result.steps[2]?.output).toMatchObject({ completion: expect.stringContaining("Mock completion"), runtime: { metadata: { provider: "mock", dryRun: true }, providerMetadata: { deterministic: true } } });
  });

  it("emits streaming lifecycle events while persisting only final structured LLM output", async () => {
    const streamed = workflow({ nodes: [{ id: "llm", type: "ai.llm", category: "ai", position: { x: 0, y: 0 }, configuration: { provider: "mock", model: "mock-deterministic-v1", temperature: 0, maxTokens: 64, timeoutMs: 5000, systemPrompt: "Return structured", userPrompt: "Customer {{customer.name}}", structuredOutputEnabled: true, outputSchema: JSON.stringify({ type: "object", required: ["name"], properties: { name: { type: "string" } } }) } }], edges: [] });
    const result = await new ExecutionService(new WorkflowService(memoryWorkflows(streamed)), memoryExecutions()).dryRun(workspaceId, "workflow-1", { customer: { name: "Ada" } });
    expect(result.events.map(event => event.type)).toEqual(expect.arrayContaining(["ExecutionStarted", "StreamingStarted", "ChunkReceived", "StreamingFinished", "ValidationSucceeded", "ExecutionCompleted"]));
    expect(result.steps[0]?.output).toMatchObject({ structuredOutput: { name: expect.any(String) }, metadata: { streamedChunks: expect.any(Number) } });
    expect(JSON.stringify(result.steps[0]?.output)).not.toContain("ChunkReceived");
  });

  it("fails a dry run safely when structured output violates the configured schema and retains validation diagnostics", async () => {
    const invalid = workflow({ nodes: [{ id: "llm", type: "ai.llm", category: "ai", position: { x: 0, y: 0 }, configuration: { provider: "mock", model: "mock-deterministic-v1", temperature: 0, maxTokens: 64, timeoutMs: 5000, systemPrompt: "Return structured", userPrompt: "Customer {{customer.name}}", structuredOutputEnabled: true, forceInvalidStructuredOutput: true, outputSchema: JSON.stringify({ type: "object", required: ["name"], properties: { name: { type: "string" } } }) } }], edges: [] });
    const result = await new ExecutionService(new WorkflowService(memoryWorkflows(invalid)), memoryExecutions()).dryRun(workspaceId, "workflow-1", { customer: { name: "Ada" } });
    expect(result.execution).toMatchObject({ status: "failed", error: { code: "AI_STRUCTURED_OUTPUT_INVALID" } });
    expect(result.steps[0]).toMatchObject({ status: "failed", output: { runtime: { structuredOutput: { enabled: true, valid: false, schema: { type: "object" }, receivedOutput: expect.any(String) } } } });
    expect(result.events.map(event => event.type)).toEqual(expect.arrayContaining(["ValidationFailed", "ExecutionFailed"]));
  });

  it("plans and dry-runs a deterministic Phase 5B orchestration graph with branch, merge, transform, HTTP, loop, delay, and retry intelligence", async () => {
    const intelligent = workflow({ nodes: [
      { id: "start", type: "trigger.manual", category: "trigger", position: { x: 0, y: 0 }, configuration: {} },
      { id: "decision", type: "logic.decision", category: "logic", position: { x: 120, y: 0 }, configuration: { leftExpression: "customer.tier", operator: "equals", rightExpression: "gold", trueBranch: "accepted", defaultBranch: "rejected" } },
      { id: "accepted", type: "transform.json", category: "data", position: { x: 260, y: -80 }, configuration: { sourceExpression: "input", operations: JSON.stringify([{ op: "set", path: "route", value: "accepted" }]) } },
      { id: "rejected", type: "transform.json", category: "data", position: { x: 260, y: 80 }, configuration: { sourceExpression: "input", operations: JSON.stringify([{ op: "set", path: "route", value: "rejected" }]) } },
      { id: "merge", type: "flow.merge", category: "logic", position: { x: 420, y: 0 }, configuration: { strategy: "mergeObjects", inputNodeIds: JSON.stringify(["accepted", "rejected"]) } },
      { id: "http", type: "integration.http", category: "integration", position: { x: 560, y: 0 }, configuration: { method: "POST", url: "https://example.test/notify", timeoutMs: 25, body: "Customer {{customer.name}}", headers: "{}", query: "{}" } },
      { id: "loop", type: "flow.loop", category: "logic", position: { x: 700, y: 0 }, configuration: { itemsExpression: "items", maxIterations: 2 } },
      { id: "delay", type: "flow.delay", category: "logic", position: { x: 840, y: 0 }, configuration: { duration: "1", unit: "seconds" } },
      { id: "retry", type: "flow.retry", category: "logic", position: { x: 980, y: 0 }, configuration: { maxRetries: 2, backoff: "linear", baseDelayMs: 10, maxDelayMs: 20 } },
    ], edges: [
      { id: "start-decision", source: "start", target: "decision" }, { id: "decision-accepted", source: "decision", target: "accepted", metadata: { branch: "accepted" } }, { id: "decision-rejected", source: "decision", target: "rejected", metadata: { branch: "rejected" } }, { id: "accepted-merge", source: "accepted", target: "merge" }, { id: "rejected-merge", source: "rejected", target: "merge" }, { id: "merge-http", source: "merge", target: "http" }, { id: "http-loop", source: "http", target: "loop" }, { id: "loop-delay", source: "loop", target: "delay" }, { id: "delay-retry", source: "delay", target: "retry" },
    ] });
    const service = new ExecutionService(new WorkflowService(memoryWorkflows(intelligent)), memoryExecutions()); const validation = await service.validate(workspaceId, "workflow-1"); const result = await service.dryRun(workspaceId, "workflow-1", { customer: { name: "Ada", tier: "gold" }, items: [{ id: 1 }, { id: 2 }, { id: 3 }] });
    expect(validation.valid).toBe(true); expect(result.execution.status).toBe("succeeded"); expect(result.plan.orderedSteps.map(step => step.nodeType)).toEqual(expect.arrayContaining(["logic.decision", "transform.json", "integration.http", "flow.merge", "flow.loop", "flow.delay", "flow.retry"]));
    expect(result.steps.find(step => step.nodeId === "accepted")).toMatchObject({ status: "succeeded", output: { transformed: { route: "accepted" } } }); expect(result.steps.find(step => step.nodeId === "rejected")).toMatchObject({ status: "skipped", error: { code: "BRANCH_NOT_SELECTED" } }); expect(result.steps.find(step => step.nodeId === "merge")).toMatchObject({ output: { merge: { sourceNodeIds: ["accepted"] } } }); expect(result.steps.find(step => step.nodeId === "http")).toMatchObject({ output: { response: { status: 200, body: { mock: true } } } }); expect(result.steps.find(step => step.nodeId === "loop")).toMatchObject({ output: { loop: { count: 2, truncated: true } } }); expect(result.steps.find(step => step.nodeId === "delay")).toMatchObject({ durationMs: 1000, output: { skippedWait: true } }); expect(result.steps.find(step => step.nodeId === "retry")).toMatchObject({ output: { retry: { scheduleMs: [10, 20] } } });
    const missingMerge = workflow({ nodes: [{ id: "merge", type: "flow.merge", category: "logic", position: { x: 0, y: 0 }, configuration: { strategy: "mergeObjects" } }], edges: [] }); expect(validateWorkflowForExecution(missingMerge).errors).toEqual(expect.arrayContaining([expect.objectContaining({ code: "MERGE_INPUTS_MISSING" })]));
    const disconnectedMerge = workflow({ nodes: [{ id: "left", type: "trigger.manual", category: "trigger", position: { x: 0, y: 0 }, configuration: {} }, { id: "right", type: "trigger.manual", category: "trigger", position: { x: 0, y: 40 }, configuration: {} }, { id: "merge", type: "flow.merge", category: "logic", position: { x: 100, y: 0 }, configuration: { strategy: "mergeObjects", inputNodeIds: JSON.stringify(["left", "missing"]) } }], edges: [{ id: "left-merge", source: "left", target: "merge" }, { id: "right-merge", source: "right", target: "merge" }] }); expect(validateWorkflowForExecution(disconnectedMerge).errors).toEqual(expect.arrayContaining([expect.objectContaining({ code: "MERGE_INPUT_UNKNOWN" })]));
  });

  it("requires approved workspace credential references for HTTP mocks without reading a credential value", async () => {
    const httpWorkflow = workflow({ nodes: [{ id: "http", type: "integration.http", category: "integration", position: { x: 0, y: 0 }, configuration: { method: "GET", url: "https://example.test/resource", headers: "{}", query: "{}", timeoutMs: 25, mockStatus: 200, credentialReferenceId: "workspace-reference" } }], edges: [] });
    const deniedCredentials = { validateHttpReferences: async () => [{ code: "HTTP_CREDENTIAL_REFERENCE_REVOKED", message: "HTTP credential reference is no longer approved", nodeId: "http" }] };
    const denied = new ExecutionService(new WorkflowService(memoryWorkflows(httpWorkflow)), memoryExecutions(), deniedCredentials as never);
    expect(await denied.validate(workspaceId, "workflow-1")).toMatchObject({ valid: false, errors: [expect.objectContaining({ code: "HTTP_CREDENTIAL_REFERENCE_REVOKED" })] });
    await expect(denied.dryRun(workspaceId, "workflow-1")).rejects.toMatchObject({ issues: [expect.objectContaining({ code: "HTTP_CREDENTIAL_REFERENCE_REVOKED" })] });

    const approvedCredentials = { validateHttpReferences: async () => [] };
    const approved = new ExecutionService(new WorkflowService(memoryWorkflows(httpWorkflow)), memoryExecutions(), approvedCredentials as never);
    const result = await approved.dryRun(workspaceId, "workflow-1");
    expect(result.steps[0]).toMatchObject({ status: "succeeded", output: { request: { credentialReference: "approved" }, response: { headers: { "x-flowforge-credential-reference": "approved", "x-flowforge-mock": "true" } } } });
    expect(JSON.stringify(result.steps[0]?.output)).not.toContain("workspace-reference");
  });

  it("runs an explicit live provider mode through the provider-neutral mock adapter and records workspace usage only", async () => {
    const providerWorkflow = workflow({ nodes: [{ id: "llm", type: "ai.llm", category: "ai", position: { x: 0, y: 0 }, configuration: { provider: "mock", model: "mock-deterministic-v1", temperature: 0, maxTokens: 64, timeoutMs: 5000, systemPrompt: "Support", userPrompt: "Hello {{customer.name}}" } }], edges: [] });
    const entries: unknown[] = []; const usage = new AiProviderUsageService({ record: async input => { entries.push(input); return { ...input, createdAt: "2026-08-26T00:00:00.000Z" }; }, list: async () => [] } as AiProviderUsageRepository);
    const result = await new ExecutionService(new WorkflowService(memoryWorkflows(providerWorkflow)), memoryExecutions(), undefined, undefined, usage).liveRun(workspaceId, "workflow-1", { customer: { name: "Ada" } });
    expect(result.execution).toMatchObject({ status: "succeeded", output: { dryRun: false } });
    expect(result.events.map(event => event.type)).toEqual(expect.arrayContaining(["StreamingStarted", "ChunkReceived", "StreamingFinished", "ExecutionCompleted"]));
    expect(entries).toEqual([expect.objectContaining({ workspaceId, providerId: "mock", modelId: "mock-deterministic-v1", status: "succeeded", totalTokens: expect.any(Number) })]);
  });

  it("preflights workspace-managed LLM nodes against the provider registry and approved reference policy before running", async () => {
    const managed = workflow({ nodes: [{ id: "llm", type: "ai.llm", category: "ai", position: { x: 0, y: 0 }, configuration: { provider: "workspace", model: "mock-deterministic-v1", temperature: 0, maxTokens: 64, timeoutMs: 5000, systemPrompt: "Support", userPrompt: "Hello" } }], edges: [] });
    const blockedSettings = { get: async () => ({ id: "policy", workspaceId, defaultProvider: "openai", defaultModel: "gpt-5.6-luna", temperature: 0, maxTokens: 256, executionTimeoutMs: 5000, dailyTokenQuota: 0, monthlyCostQuotaMicros: 0, createdAt: "", updatedAt: "" }) };
    const service = new ExecutionService(new WorkflowService(memoryWorkflows(managed)), memoryExecutions(), undefined, blockedSettings as never);
    expect(await service.validate(workspaceId, "workflow-1")).toMatchObject({ valid: false, errors: [expect.objectContaining({ code: "AI_PROVIDER_CREDENTIAL_REFERENCE_REQUIRED", nodeId: "llm" })] });
  });

  it("blocks a live workspace-managed LLM run at quota preflight before invoking a provider adapter", async () => {
    const managed = workflow({ nodes: [{ id: "llm", type: "ai.llm", category: "ai", position: { x: 0, y: 0 }, configuration: { provider: "workspace", model: "mock-deterministic-v1", temperature: 0, maxTokens: 64, timeoutMs: 5000, systemPrompt: "Support", userPrompt: "Hello" } }], edges: [] });
    const settings = { get: async () => ({ id: "policy", workspaceId, defaultProvider: "mock", defaultModel: "mock-deterministic-v1", temperature: 0, maxTokens: 256, executionTimeoutMs: 5000, dailyTokenQuota: 64, monthlyCostQuotaMicros: 0, perMinuteRequestLimit: 0, createdAt: "", updatedAt: "" }) }; const usage = { assertWithinRateLimit: async () => undefined, assertWithinQuota: async () => { throw Object.assign(new Error("Workspace daily provider token quota would be exceeded"), { code: "AI_PROVIDER_DAILY_TOKEN_QUOTA_EXCEEDED" }); }, record: async () => undefined };
    const result = await new ExecutionService(new WorkflowService(memoryWorkflows(managed)), memoryExecutions(), undefined, settings as never, usage as never).liveRun(workspaceId, "workflow-1");
    expect(result.execution).toMatchObject({ status: "failed", error: { code: "AI_PROVIDER_DAILY_TOKEN_QUOTA_EXCEEDED" } });
    expect(result.steps[0]).toMatchObject({ status: "failed", error: { code: "AI_PROVIDER_DAILY_TOKEN_QUOTA_EXCEEDED" } });
  });

  it("blocks the configured Anthropic fallback in OpenAI-only mode without reaching an Anthropic endpoint", async () => {
    const managed = workflow({ nodes: [{ id: "llm", type: "ai.llm", category: "ai", position: { x: 0, y: 0 }, configuration: { provider: "workspace", model: "ignored-by-workspace-policy", temperature: 0, maxTokens: 16, timeoutMs: 5000, systemPrompt: "Support", userPrompt: "Return a test result" } }], edges: [] });
    const policy = { id: "policy", workspaceId, defaultProvider: "openai", defaultModel: "gpt-5.6-luna", fallbackProvider: "anthropic", fallbackModel: ANTHROPIC_HAIKU_4_5_MODEL, credentialReferenceId: "approved-reference", temperature: 0, maxTokens: 16, executionTimeoutMs: 5000, dailyTokenQuota: 0, monthlyCostQuotaMicros: 0, perMinuteRequestLimit: 0, createdAt: "", updatedAt: "" };
    const records: unknown[] = [];
    const usage = new AiProviderUsageService({ record: async entry => { const stored = { ...entry, createdAt: new Date().toISOString() }; records.push(stored); return stored; }, list: async () => records } as AiProviderUsageRepository);
    const calls: { url: string; body: string }[] = [];
    const originalFetch = globalThis.fetch; const previousOpenAiKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = "mock-openai-key";
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url); calls.push({ url: target, body: String(init?.body ?? "") });
      if (target.includes("api.openai.com")) return new Response(JSON.stringify({ error: { message: "mock transient failure" } }), { status: 429, headers: { "content-type": "application/json" } });
      throw new Error("Unexpected provider endpoint");
    }) as typeof fetch;
    try {
      const result = await new ExecutionService(new WorkflowService(memoryWorkflows(managed)), memoryExecutions(), { validateHttpReferences: async () => [], approvedReference: async () => true } as never, { get: async () => policy } as never, usage).liveRun(workspaceId, "workflow-1");
      expect(ANTHROPIC_FALLBACK_ENABLED).toBe(false);
      expect(calls.filter(call => call.url.includes("api.openai.com"))).toHaveLength(2);
      expect(calls.some(call => call.url.includes("api.anthropic.com"))).toBe(false);
      expect(result.execution).toMatchObject({ status: "failed", error: { code: "AI_PROVIDER_RATE_LIMIT" } });
      expect(result.events).toEqual(expect.arrayContaining([expect.objectContaining({ type: "ProviderFallbackBlocked", data: expect.objectContaining({ fallbackProvider: "anthropic", fallbackIndex: 1 }) })]));
      expect(result.events.map(event => event.type)).not.toEqual(expect.arrayContaining(["ProviderFallbackStarted", "ProviderFallbackCompleted"]));
      expect(records).toEqual([expect.objectContaining({ providerId: "openai", status: "failed", fallbackIndex: 0 })]);
      expect(JSON.stringify(result.events)).not.toContain("mock-openai-key");
    } finally {
      globalThis.fetch = originalFetch;
      if (previousOpenAiKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = previousOpenAiKey;
    }
  });
});
