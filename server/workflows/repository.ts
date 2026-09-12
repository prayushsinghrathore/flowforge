import type { CanonicalWorkflowDefinition } from "@flowforge/common";
import { and, desc, eq } from "drizzle-orm";
import { workflows } from "../../drizzle/schema";
import { getDb } from "../db";

export class WorkflowStorageUnavailableError extends Error {
  constructor() {
    super("Workflow storage is unavailable");
    this.name = "WorkflowStorageUnavailableError";
  }
}

export class StoredWorkflowDefinitionError extends Error {
  constructor() {
    super("A persisted workflow definition could not be decoded");
    this.name = "StoredWorkflowDefinitionError";
  }
}

type WorkflowRecord = typeof workflows.$inferSelect;
const localWorkflows = new Map<string, { workspaceId: string; workflow: CanonicalWorkflowDefinition }>();
const localOnly = () => process.env.NODE_ENV !== "production" && !process.env.DATABASE_URL;

type StoredGraph = Pick<CanonicalWorkflowDefinition, "nodes" | "edges" | "metadata">;

function mapRecord(record: WorkflowRecord): CanonicalWorkflowDefinition {
  try {
    const graph = JSON.parse(record.definition) as StoredGraph;
    return {
      id: record.id,
      name: record.name,
      ...(record.description ? { description: record.description } : {}),
      schemaVersion: record.schemaVersion,
      nodes: graph.nodes,
      edges: graph.edges,
      ...(graph.metadata ? { metadata: graph.metadata } : {}),
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  } catch {
    throw new StoredWorkflowDefinitionError();
  }
}

async function database() {
  const db = await getDb();
  if (!db) throw new WorkflowStorageUnavailableError();
  return db;
}

export interface WorkflowRepository {
  list(workspaceId: string): Promise<CanonicalWorkflowDefinition[]>;
  findById(workspaceId: string, id: string): Promise<CanonicalWorkflowDefinition | undefined>;
  create(workspaceId: string, workflow: CanonicalWorkflowDefinition): Promise<CanonicalWorkflowDefinition>;
  replace(workspaceId: string, workflow: CanonicalWorkflowDefinition): Promise<CanonicalWorkflowDefinition | undefined>;
  remove(workspaceId: string, id: string): Promise<boolean>;
}

export const workflowRepository: WorkflowRepository = {
  async list(workspaceId) {
    if (localOnly()) return Array.from(localWorkflows.values()).filter(value => value.workspaceId === workspaceId).map(value => value.workflow).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const db = await database();
    return (await db.select().from(workflows).where(eq(workflows.workspaceId, workspaceId)).orderBy(desc(workflows.updatedAt))).map(mapRecord);
  },
  async findById(workspaceId, id) {
    if (localOnly()) return localWorkflows.get(id)?.workspaceId === workspaceId ? localWorkflows.get(id)?.workflow : undefined;
    const db = await database();
    const [record] = await db.select().from(workflows).where(and(eq(workflows.id, id), eq(workflows.workspaceId, workspaceId))).limit(1);
    return record ? mapRecord(record) : undefined;
  },
  async create(workspaceId, workflow) {
    if (localOnly()) { localWorkflows.set(workflow.id, { workspaceId, workflow }); return workflow; }
    const db = await database();
    await db.insert(workflows).values({
      id: workflow.id,
      workspaceId,
      name: workflow.name,
      description: workflow.description ?? null,
      schemaVersion: workflow.schemaVersion,
      definition: JSON.stringify({ nodes: workflow.nodes, edges: workflow.edges, metadata: workflow.metadata }),
      createdAt: new Date(workflow.createdAt),
      updatedAt: new Date(workflow.updatedAt),
    });
    return workflow;
  },
  async replace(workspaceId, workflow) {
    if (localOnly()) { const current = localWorkflows.get(workflow.id); if (!current || current.workspaceId !== workspaceId) return undefined; localWorkflows.set(workflow.id, { workspaceId, workflow }); return workflow; }
    const db = await database();
    const result = await db.update(workflows).set({
      name: workflow.name,
      description: workflow.description ?? null,
      schemaVersion: workflow.schemaVersion,
      definition: JSON.stringify({ nodes: workflow.nodes, edges: workflow.edges, metadata: workflow.metadata }),
      updatedAt: new Date(workflow.updatedAt),
    }).where(and(eq(workflows.id, workflow.id), eq(workflows.workspaceId, workspaceId)));
    return result[0].affectedRows > 0 ? workflow : undefined;
  },
  async remove(workspaceId, id) {
    if (localOnly()) { const current = localWorkflows.get(id); return Boolean(current?.workspaceId === workspaceId && localWorkflows.delete(id)); }
    const db = await database();
    const result = await db.delete(workflows).where(and(eq(workflows.id, id), eq(workflows.workspaceId, workspaceId)));
    return result[0].affectedRows > 0;
  },
};
