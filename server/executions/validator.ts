import {
  EXECUTION_RECOGNIZED_NODE_TYPES,
  type CanonicalWorkflowDefinition,
  type ExecutionIssue,
  type WorkflowValidationResult,
} from "@flowforge/common";
import { aiRuntimeFor } from "../ai-runtime/nodeRuntime";
import { templateExpressions } from "../ai-runtime/prompt";
import { intelligenceRuntimeFor } from "../intelligence-runtime/runtime";

function issue(code: string, message: string, reference: Partial<Pick<ExecutionIssue, "nodeId" | "edgeId">> = {}): ExecutionIssue {
  return { code, message, ...reference };
}

function requiredConfigurationIssue(type: string, configuration: Readonly<Record<string, unknown>>, nodeId: string): ExecutionIssue | undefined {
  if (type === "logic.condition") {
    const left = configuration.leftExpression;
    const expression = configuration.expression;
    if ((typeof left === "string" && left.trim()) || (typeof expression === "string" && expression.trim())) return undefined;
    return issue("NODE_CONFIGURATION_REQUIRED", "logic.condition requires a non-empty 'expression' or 'leftExpression' configuration value", { nodeId });
  }
  const requiredKey = type === "transform.data" ? "mapping" : undefined;
  if (!requiredKey) return undefined;
  const value = configuration[requiredKey];
  return typeof value === "string" && value.trim().length > 0
    ? undefined
    : issue("NODE_CONFIGURATION_REQUIRED", `${type} requires a non-empty '${requiredKey}' configuration value`, { nodeId });
}

function variableReferenceIssues(workflow: CanonicalWorkflowDefinition): ExecutionIssue[] {
  const variableNodes = workflow.nodes.filter(node => node.type === "ai.variable");
  const byName = new Map(variableNodes.map(node => [typeof node.configuration.name === "string" ? node.configuration.name : "", node]));
  const dependencies = new Map<string, string[]>();
  for (const node of variableNodes) {
    const name = typeof node.configuration.name === "string" ? node.configuration.name : "";
    const value = node.configuration.value;
    if (!name || typeof value !== "string") continue;
    try { dependencies.set(name, templateExpressions(value).map(expression => expression.split(".")[0]!).filter(reference => byName.has(reference))); } catch { /* node runtime reports template syntax */ }
  }
  const visiting = new Set<string>(); const visited = new Set<string>(); const stack: string[] = []; const cyclic = new Set<string>();
  const visit = (name: string): void => { if (visiting.has(name)) { const start = stack.indexOf(name); stack.slice(start).forEach(value => cyclic.add(value)); return; } if (visited.has(name)) return; visiting.add(name); stack.push(name); (dependencies.get(name) ?? []).forEach(visit); stack.pop(); visiting.delete(name); visited.add(name); };
  Array.from(dependencies.keys()).forEach(visit);
  return Array.from(cyclic).flatMap(name => { const node = byName.get(name); return node ? [issue("AI_VARIABLE_CIRCULAR", `Variable '${name}' participates in a circular reference`, { nodeId: node.id })] : []; });
}

function declaredBranchNames(node: CanonicalWorkflowDefinition["nodes"][number]): readonly string[] {
  const names = new Set<string>();
  const add = (value: unknown) => { if (typeof value === "string" && value.trim()) names.add(value.trim()); };
  if (node.type === "logic.decision") {
    add(node.configuration.trueBranch); add(node.configuration.falseBranch); add(node.configuration.defaultBranch);
    try { const branches = JSON.parse(typeof node.configuration.branches === "string" ? node.configuration.branches : "[]"); if (Array.isArray(branches)) branches.forEach(value => add(value && typeof value === "object" ? (value as Record<string, unknown>).name : undefined)); } catch { /* Intelligence runtime reports malformed branch JSON. */ }
  } else if (node.type === "logic.switch") {
    add(node.configuration.defaultBranch);
    try { const cases = JSON.parse(typeof node.configuration.cases === "string" ? node.configuration.cases : "[]"); if (Array.isArray(cases)) cases.forEach(value => add(value && typeof value === "object" ? (value as Record<string, unknown>).name : undefined)); } catch { /* Intelligence runtime reports malformed case JSON. */ }
  }
  return Array.from(names).sort();
}
function selectedMergeInputs(node: CanonicalWorkflowDefinition["nodes"][number]): readonly string[] | undefined {
  const raw = node.configuration.inputNodeIds;
  if (raw === undefined || raw === "") return undefined;
  try { const parsed = typeof raw === "string" ? JSON.parse(raw) : raw; return Array.isArray(parsed) && parsed.every(value => typeof value === "string" && value.trim()) ? parsed.map(value => value.trim()) : undefined; } catch { return undefined; }
}

export function hasWorkflowCycle(workflow: CanonicalWorkflowDefinition): boolean {
  const outgoing = new Map<string, string[]>();
  for (const node of workflow.nodes) outgoing.set(node.id, []);
  for (const edge of workflow.edges) outgoing.get(edge.source)?.push(edge.target);
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (nodeId: string): boolean => {
    if (visiting.has(nodeId)) return true;
    if (visited.has(nodeId)) return false;
    visiting.add(nodeId);
    const cycle = (outgoing.get(nodeId) ?? []).some(visit);
    visiting.delete(nodeId);
    visited.add(nodeId);
    return cycle;
  };
  return Array.from(outgoing.keys()).some(visit);
}

/** Validates the executable graph without changing a persisted workflow definition. */
export function validateWorkflowForExecution(workflow: CanonicalWorkflowDefinition): WorkflowValidationResult {
  const errors: ExecutionIssue[] = [];
  const warnings: ExecutionIssue[] = [];
  if (!workflow.id || !workflow.name.trim()) errors.push(issue("WORKFLOW_MALFORMED", "Workflow identity and name are required"));
  if (workflow.nodes.length === 0) errors.push(issue("WORKFLOW_EMPTY", "A dry run requires at least one workflow node"));

  const nodeIds = new Set<string>();
  const edgeIds = new Set<string>();
  const connections = new Set<string>();
  for (const node of workflow.nodes) {
    if (!node.id || !node.type || !Number.isFinite(node.position.x) || !Number.isFinite(node.position.y)) {
      errors.push(issue("NODE_MALFORMED", "Node identity, type, and finite position are required", { nodeId: node.id || undefined }));
      continue;
    }
    if (nodeIds.has(node.id)) errors.push(issue("NODE_ID_DUPLICATE", `Node '${node.id}' is duplicated`, { nodeId: node.id }));
    nodeIds.add(node.id);
    if (!(EXECUTION_RECOGNIZED_NODE_TYPES as readonly string[]).includes(node.type)) errors.push(issue("NODE_TYPE_UNRECOGNIZED", `Node '${node.type}' is not recognized for execution planning`, { nodeId: node.id }));
    const configurationError = requiredConfigurationIssue(node.type, node.configuration, node.id);
    if (configurationError) errors.push(configurationError);
    errors.push(...(aiRuntimeFor(node.type)?.validate(node) ?? []));
    errors.push(...(intelligenceRuntimeFor(node.type)?.validate(node) ?? []));
    if (node.type === "http.placeholder" || node.type === "ai.placeholder") warnings.push(issue("NODE_DRY_RUN_SKIPPED", `${node.type} is a non-executing Phase 3 placeholder`, { nodeId: node.id }));
  }
  const incoming = new Map<string, number>(workflow.nodes.map(node => [node.id, 0]));
  const outgoingEdges = new Map<string, typeof workflow.edges>(workflow.nodes.map(node => [node.id, []]));
  for (const edge of workflow.edges) {
    if (!edge.id || !edge.source || !edge.target) {
      errors.push(issue("EDGE_MALFORMED", "Edge identity, source, and target are required", { edgeId: edge.id || undefined }));
      continue;
    }
    if (edgeIds.has(edge.id)) errors.push(issue("EDGE_ID_DUPLICATE", `Edge '${edge.id}' is duplicated`, { edgeId: edge.id }));
    edgeIds.add(edge.id);
    if (!nodeIds.has(edge.source)) errors.push(issue("EDGE_SOURCE_MISSING", `Edge '${edge.id}' references missing source '${edge.source}'`, { edgeId: edge.id }));
    if (!nodeIds.has(edge.target)) errors.push(issue("EDGE_TARGET_MISSING", `Edge '${edge.id}' references missing target '${edge.target}'`, { edgeId: edge.id }));
    if (edge.source === edge.target) errors.push(issue("EDGE_SELF_CONNECTION", `Edge '${edge.id}' cannot connect a node to itself`, { edgeId: edge.id }));
    const connection = `${edge.source}->${edge.target}`;
    if (connections.has(connection)) errors.push(issue("EDGE_CONNECTION_DUPLICATE", `Connection '${connection}' is duplicated`, { edgeId: edge.id }));
    connections.add(connection);
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
    outgoingEdges.set(edge.source, [...(outgoingEdges.get(edge.source) ?? []), edge]);
    const source = workflow.nodes.find(node => node.id === edge.source);
    if (source?.type === "logic.decision" || source?.type === "logic.switch") {
      const branch = typeof edge.metadata?.branch === "string" ? edge.metadata.branch : undefined;
      if (!branch) warnings.push(issue("BRANCH_EDGE_UNNAMED", `Branch edge '${edge.id}' uses default execution because no branch metadata was supplied`, { edgeId: edge.id }));
    }
  }
  for (const node of workflow.nodes) {
    if (node.type === "flow.merge" && (incoming.get(node.id) ?? 0) < 2) errors.push(issue("MERGE_INPUTS_MISSING", "Merge nodes require at least two incoming workflow paths", { nodeId: node.id }));
    if (node.type === "flow.merge") { const selected = selectedMergeInputs(node); if (node.configuration.inputNodeIds !== undefined && !selected) errors.push(issue("MERGE_INPUT_SELECTION_INVALID", "Merge inputNodeIds must be a JSON array of non-empty node IDs", { nodeId: node.id })); if (selected) { const upstream = new Set(workflow.edges.filter(edge => edge.target === node.id).map(edge => edge.source)); selected.filter(source => !nodeIds.has(source)).forEach(source => errors.push(issue("MERGE_INPUT_UNKNOWN", `Merge node '${node.id}' selects missing node '${source}'`, { nodeId: node.id }))); selected.filter(source => nodeIds.has(source) && !upstream.has(source)).forEach(source => errors.push(issue("MERGE_INPUT_NOT_CONNECTED", `Merge node '${node.id}' selects '${source}' without an incoming path`, { nodeId: node.id }))); } }
    if (!incoming.get(node.id) && node.type !== "trigger.manual" && node.type !== "logic.start") warnings.push(issue("WORKFLOW_NODE_UNREACHABLE", `Node '${node.id}' has no upstream path`, { nodeId: node.id }));
    if (node.type === "logic.decision" || node.type === "logic.switch") {
      const declared = declaredBranchNames(node); const linked = new Set<string>();
      for (const edge of outgoingEdges.get(node.id) ?? []) {
        const branch = typeof edge.metadata?.branch === "string" ? edge.metadata.branch : undefined;
        if (!branch) continue;
        linked.add(branch);
        if (!declared.includes(branch)) errors.push(issue("BRANCH_EDGE_UNKNOWN", `Branch edge '${edge.id}' names '${branch}', which is not declared by '${node.id}'`, { edgeId: edge.id }));
      }
      declared.filter(branch => !linked.has(branch)).forEach(branch => warnings.push(issue("BRANCH_OUTPUT_UNMAPPED", `Declared branch '${branch}' on '${node.id}' has no matching outgoing edge`, { nodeId: node.id })));
    }
  }
  errors.push(...variableReferenceIssues(workflow));
  if (errors.length === 0 && hasWorkflowCycle(workflow)) errors.push(issue("WORKFLOW_CYCLE", "Phase 3 dry runs require an acyclic workflow graph"));
  return { valid: errors.length === 0, errors, warnings };
}
