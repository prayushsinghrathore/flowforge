import { and, asc, eq, lte } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { workflowTriggers } from "../../drizzle/schema";
import { getDb } from "../db";
import { WorkflowStorageUnavailableError } from "../workflows/repository";
import type { CreateWorkflowTrigger, WorkflowTrigger, WorkflowTriggerRepository } from "./types";

const iso = (value: Date | null) => value?.toISOString();
type TriggerRecord = typeof workflowTriggers.$inferSelect;
function map(record: TriggerRecord): WorkflowTrigger { return { id: record.id, workspaceId: record.workspaceId, workflowId: record.workflowId, type: record.type, name: record.name, ...(record.schedule ? { schedule: record.schedule } : {}), ...(record.secretHash ? { secretHash: record.secretHash } : {}), enabled: record.enabled, ...(iso(record.nextRunAt) ? { nextRunAt: iso(record.nextRunAt) } : {}), createdByUserId: record.createdByUserId, createdAt: record.createdAt.toISOString(), updatedAt: record.updatedAt.toISOString() }; }
async function database() { const db = await getDb(); if (!db) throw new WorkflowStorageUnavailableError(); return db; }

const durableWorkflowTriggerRepository: WorkflowTriggerRepository = {
  async list(workspaceId, workflowId) { const db = await database(); return (await db.select().from(workflowTriggers).where(and(eq(workflowTriggers.workspaceId, workspaceId), eq(workflowTriggers.workflowId, workflowId))).orderBy(asc(workflowTriggers.createdAt))).map(map); },
  async find(id) { const db = await database(); const [record] = await db.select().from(workflowTriggers).where(eq(workflowTriggers.id, id)).limit(1); return record ? map(record) : undefined; },
  async create(input) { const db = await database(); const now = new Date(); const id = randomUUID(); await db.insert(workflowTriggers).values({ id, workspaceId: input.workspaceId, workflowId: input.workflowId, type: input.type, name: input.name, schedule: input.schedule ?? null, secretHash: input.secretHash ?? null, enabled: input.enabled, nextRunAt: input.nextRunAt ? new Date(input.nextRunAt) : null, createdByUserId: input.createdByUserId, createdAt: now, updatedAt: now }); const result = await this.find(id); if (!result) throw new WorkflowStorageUnavailableError(); return result; },
  async update(id, workspaceId, patch) { const db = await database(); const now = new Date(); await db.update(workflowTriggers).set({ ...(patch.name !== undefined ? { name: patch.name } : {}), ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}), ...(patch.schedule !== undefined ? { schedule: patch.schedule } : {}), ...(patch.nextRunAt !== undefined ? { nextRunAt: new Date(patch.nextRunAt) } : {}), updatedAt: now }).where(and(eq(workflowTriggers.id, id), eq(workflowTriggers.workspaceId, workspaceId))); const result = await this.find(id); return result?.workspaceId === workspaceId ? result : undefined; },
  async remove(id, workspaceId) { const db = await database(); const result = await db.delete(workflowTriggers).where(and(eq(workflowTriggers.id, id), eq(workflowTriggers.workspaceId, workspaceId))); return Number(result[0]?.affectedRows ?? 0) > 0; },
  async due(now) { const db = await database(); return (await db.select().from(workflowTriggers).where(and(eq(workflowTriggers.type, "schedule"), eq(workflowTriggers.enabled, true), lte(workflowTriggers.nextRunAt, now))).orderBy(asc(workflowTriggers.nextRunAt))).map(map); },
  async advance(id, expectedNextRunAt, nextRunAt) { const db = await database(); const result = await db.update(workflowTriggers).set({ nextRunAt: new Date(nextRunAt), updatedAt: new Date() }).where(and(eq(workflowTriggers.id, id), eq(workflowTriggers.nextRunAt, new Date(expectedNextRunAt)), eq(workflowTriggers.enabled, true))); return Number(result[0]?.affectedRows ?? 0) === 1; },
};

export class InMemoryWorkflowTriggerRepository implements WorkflowTriggerRepository {
  private readonly values = new Map<string, WorkflowTrigger>();
  async list(workspaceId: string, workflowId: string) { return Array.from(this.values.values()).filter(value => value.workspaceId === workspaceId && value.workflowId === workflowId); }
  async find(id: string) { return this.values.get(id); }
  async create(input: CreateWorkflowTrigger) { const now = new Date().toISOString(); const value: WorkflowTrigger = { id: randomUUID(), ...input, createdAt: now, updatedAt: now }; this.values.set(value.id, value); return value; }
  async update(id: string, workspaceId: string, patch: Partial<Pick<WorkflowTrigger, "name" | "enabled" | "schedule" | "nextRunAt">>) { const value = this.values.get(id); if (!value || value.workspaceId !== workspaceId) return undefined; const updated = { ...value, ...patch, updatedAt: new Date().toISOString() }; this.values.set(id, updated); return updated; }
  async remove(id: string, workspaceId: string) { const value = this.values.get(id); return Boolean(value?.workspaceId === workspaceId && this.values.delete(id)); }
  async due(now: Date) { return Array.from(this.values.values()).filter(value => value.type === "schedule" && value.enabled && value.nextRunAt && new Date(value.nextRunAt) <= now); }
  async advance(id: string, expectedNextRunAt: string, nextRunAt: string) { const value = this.values.get(id); if (!value || !value.enabled || value.nextRunAt !== expectedNextRunAt) return false; this.values.set(id, { ...value, nextRunAt, updatedAt: new Date().toISOString() }); return true; }
}

/** Keep trigger API/scheduler state shared during local development; production remains database-backed. */
export const workflowTriggerRepository: WorkflowTriggerRepository = process.env.DATABASE_URL ? durableWorkflowTriggerRepository : new InMemoryWorkflowTriggerRepository();
