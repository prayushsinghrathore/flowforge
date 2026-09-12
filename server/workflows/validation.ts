import {
  WORKFLOW_NODE_CATEGORIES,
  WORKFLOW_SCHEMA_VERSION,
  type CanonicalWorkflowDefinition,
  type WorkflowEdge,
  type WorkflowMetadata,
  type WorkflowNode,
} from "@flowforge/common";
import { z } from "zod";

const metadataSchema = z.record(z.string(), z.unknown());

const nodeSchema = z.object({
  id: z.string().trim().min(1).max(128),
  type: z.string().trim().min(1).max(128),
  category: z.enum(WORKFLOW_NODE_CATEGORIES),
  position: z.object({ x: z.number().finite(), y: z.number().finite() }),
  configuration: metadataSchema,
  metadata: metadataSchema.optional(),
});

const edgeSchema = z.object({
  id: z.string().trim().min(1).max(128),
  source: z.string().trim().min(1).max(128),
  target: z.string().trim().min(1).max(128),
  metadata: metadataSchema.optional(),
});

export const workflowDraftSchema = z.object({
  name: z.string().trim().min(1, "Workflow name is required").max(160),
  description: z.string().trim().max(2_000).optional(),
  schemaVersion: z.string().trim().min(1).max(32).default(WORKFLOW_SCHEMA_VERSION),
  nodes: z.array(nodeSchema),
  edges: z.array(edgeSchema),
  metadata: metadataSchema.optional(),
});

export type WorkflowDraft = z.infer<typeof workflowDraftSchema>;

export class WorkflowValidationError extends Error {
  constructor(public readonly issues: readonly string[]) {
    super("Workflow definition is invalid");
    this.name = "WorkflowValidationError";
  }
}

function findInlineSecrets(value: unknown, path = "configuration"): string[] {
  if (!value || typeof value !== "object") return [];

  return Object.entries(value as Record<string, unknown>).flatMap(([key, nestedValue]) => {
    const nestedPath = `${path}.${key}`;
    const looksSensitive = /(?:api[-_]?key|password|access[-_]?token|secret|authorization)/i.test(key);
    const isReference = /(?:ref|reference|id)$/i.test(key);

    if (looksSensitive && !isReference && typeof nestedValue === "string" && nestedValue.trim()) {
      return `${nestedPath} must reference an isolated credential rather than contain a secret value`;
    }

    return findInlineSecrets(nestedValue, nestedPath);
  });
}

function semanticIssues(nodes: readonly WorkflowNode[], edges: readonly WorkflowEdge[]): string[] {
  const issues: string[] = [];
  const nodeIds = new Set<string>();
  const edgeIds = new Set<string>();
  const connections = new Set<string>();

  for (const node of nodes) {
    if (nodeIds.has(node.id)) issues.push(`Node id '${node.id}' is duplicated`);
    nodeIds.add(node.id);
    issues.push(...findInlineSecrets(node.configuration, `nodes.${node.id}.configuration`));
  }

  for (const edge of edges) {
    if (edgeIds.has(edge.id)) issues.push(`Edge id '${edge.id}' is duplicated`);
    edgeIds.add(edge.id);
    if (!nodeIds.has(edge.source)) issues.push(`Edge '${edge.id}' references missing source '${edge.source}'`);
    if (!nodeIds.has(edge.target)) issues.push(`Edge '${edge.id}' references missing target '${edge.target}'`);
    if (edge.source === edge.target) issues.push(`Edge '${edge.id}' cannot self-connect in Phase 1`);
    const connection = `${edge.source}->${edge.target}`;
    if (connections.has(connection)) issues.push(`Connection '${connection}' is duplicated`);
    connections.add(connection);
  }

  return issues;
}

export function parseWorkflowDraft(input: unknown): WorkflowDraft {
  const parsed = workflowDraftSchema.safeParse(input);
  if (!parsed.success) {
    throw new WorkflowValidationError(parsed.error.issues.map(issue => `${issue.path.join(".") || "workflow"}: ${issue.message}`));
  }

  const issues = semanticIssues(parsed.data.nodes, parsed.data.edges);
  if (issues.length > 0) throw new WorkflowValidationError(issues);

  return parsed.data;
}

export function toCanonicalWorkflow(
  id: string,
  draft: WorkflowDraft,
  createdAt: string,
  updatedAt = createdAt,
): CanonicalWorkflowDefinition {
  return {
    id,
    name: draft.name,
    ...(draft.description ? { description: draft.description } : {}),
    schemaVersion: draft.schemaVersion,
    nodes: draft.nodes,
    edges: draft.edges,
    ...(draft.metadata ? { metadata: draft.metadata as WorkflowMetadata } : {}),
    createdAt,
    updatedAt,
  };
}
