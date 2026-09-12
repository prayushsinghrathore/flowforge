import type { CanonicalWorkflowDefinition, ExecutionPlan, ExecutionPlanStep } from "@flowforge/common";
import { validateWorkflowForExecution } from "./validator";

/** Produces a stable topological ordering independent of canvas rendering order. */
export function createExecutionPlan(workflow: CanonicalWorkflowDefinition): ExecutionPlan {
  const validation = validateWorkflowForExecution(workflow);
  if (!validation.valid) return { workflowId: workflow.id, workflowVersion: workflow.schemaVersion, orderedSteps: [], validation };

  const dependencies = new Map(workflow.nodes.map(node => [node.id, new Set<string>()]));
  const outgoing = new Map(workflow.nodes.map(node => [node.id, new Set<string>()]));
  for (const edge of workflow.edges) {
    dependencies.get(edge.target)?.add(edge.source);
    outgoing.get(edge.source)?.add(edge.target);
  }
  const available = Array.from(dependencies.entries()).filter(([, values]) => values.size === 0).map(([id]) => id).sort();
  const orderedNodeIds: string[] = [];
  while (available.length) {
    const nodeId = available.shift()!;
    orderedNodeIds.push(nodeId);
    for (const targetId of Array.from(outgoing.get(nodeId) ?? new Set<string>()).sort()) {
      const targetDependencies = dependencies.get(targetId)!;
      targetDependencies.delete(nodeId);
      if (targetDependencies.size === 0) {
        available.push(targetId);
        available.sort();
      }
    }
  }
  const byId = new Map(workflow.nodes.map(node => [node.id, node]));
  const orderedSteps: ExecutionPlanStep[] = orderedNodeIds.map((nodeId, index) => ({
    nodeId,
    nodeType: byId.get(nodeId)!.type,
    sequence: index + 1,
    dependencies: [...(workflow.edges.filter(edge => edge.target === nodeId).map(edge => edge.source))].sort(),
  }));
  return { workflowId: workflow.id, workflowVersion: workflow.schemaVersion, orderedSteps, validation };
}
