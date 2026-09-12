import type { ExecutionIssue, WorkflowExecution, WorkflowExecutionStep } from "@flowforge/common";
import { asc, desc, eq } from "drizzle-orm";
import { executionSteps, executions } from "../../drizzle/schema";
import { getDb } from "../db";
import { WorkflowStorageUnavailableError } from "../workflows/repository";

type ExecutionRecord = typeof executions.$inferSelect;
type StepRecord = typeof executionSteps.$inferSelect;
type JsonValue = Readonly<Record<string, unknown>>;

function encode(value: JsonValue | ExecutionIssue | undefined): string | null { return value ? JSON.stringify(value) : null; }
function decode<T>(value: string | null): T | undefined { if (!value) return undefined; try { return JSON.parse(value) as T; } catch { return undefined; } }
function toIso(value: Date | null): string | undefined { return value?.toISOString(); }

function mapExecution(record: ExecutionRecord): WorkflowExecution {
  return { id: record.id, workflowId: record.workflowId, workflowVersion: record.workflowVersion, status: record.status, ...(decode<JsonValue>(record.input) ? { input: decode<JsonValue>(record.input) } : {}), ...(decode<JsonValue>(record.output) ? { output: decode<JsonValue>(record.output) } : {}), ...(decode<ExecutionIssue>(record.error) ? { error: decode<ExecutionIssue>(record.error) } : {}), ...(toIso(record.startedAt) ? { startedAt: toIso(record.startedAt) } : {}), ...(toIso(record.completedAt) ? { completedAt: toIso(record.completedAt) } : {}), createdAt: record.createdAt.toISOString() };
}
function mapStep(record: StepRecord): WorkflowExecutionStep {
  return { id: record.id, executionId: record.executionId, nodeId: record.nodeId, nodeType: record.nodeType, status: record.status, sequence: record.sequence, ...(decode<JsonValue>(record.input) ? { input: decode<JsonValue>(record.input) } : {}), ...(decode<JsonValue>(record.output) ? { output: decode<JsonValue>(record.output) } : {}), ...(decode<ExecutionIssue>(record.error) ? { error: decode<ExecutionIssue>(record.error) } : {}), ...(toIso(record.startedAt) ? { startedAt: toIso(record.startedAt) } : {}), ...(toIso(record.completedAt) ? { completedAt: toIso(record.completedAt) } : {}), ...(record.durationMs !== null ? { durationMs: record.durationMs } : {}) };
}
async function database() { const db = await getDb(); if (!db) throw new WorkflowStorageUnavailableError(); return db; }

export interface ExecutionRepository {
  createExecution(execution: WorkflowExecution): Promise<WorkflowExecution>;
  updateExecution(execution: WorkflowExecution): Promise<WorkflowExecution>;
  findExecution(id: string): Promise<WorkflowExecution | undefined>;
  listExecutions(workflowId: string): Promise<WorkflowExecution[]>;
  createStep(step: WorkflowExecutionStep): Promise<WorkflowExecutionStep>;
  updateStep(step: WorkflowExecutionStep): Promise<WorkflowExecutionStep>;
  listSteps(executionId: string): Promise<WorkflowExecutionStep[]>;
}

export const executionRepository: ExecutionRepository = {
  async createExecution(execution) { const db = await database(); const now = new Date(execution.createdAt); await db.insert(executions).values({ id: execution.id, workflowId: execution.workflowId, workflowVersion: execution.workflowVersion, status: execution.status, input: encode(execution.input), output: encode(execution.output), error: encode(execution.error), startedAt: execution.startedAt ? new Date(execution.startedAt) : null, completedAt: execution.completedAt ? new Date(execution.completedAt) : null, createdAt: now, updatedAt: now }); return execution; },
  async updateExecution(execution) { const db = await database(); await db.update(executions).set({ status: execution.status, input: encode(execution.input), output: encode(execution.output), error: encode(execution.error), startedAt: execution.startedAt ? new Date(execution.startedAt) : null, completedAt: execution.completedAt ? new Date(execution.completedAt) : null }).where(eq(executions.id, execution.id)); return execution; },
  async findExecution(id) { const db = await database(); const [record] = await db.select().from(executions).where(eq(executions.id, id)).limit(1); return record ? mapExecution(record) : undefined; },
  async listExecutions(workflowId) { const db = await database(); return (await db.select().from(executions).where(eq(executions.workflowId, workflowId)).orderBy(desc(executions.createdAt))).map(mapExecution); },
  async createStep(step) { const db = await database(); await db.insert(executionSteps).values({ id: step.id, executionId: step.executionId, nodeId: step.nodeId, nodeType: step.nodeType, status: step.status, sequence: step.sequence, input: encode(step.input), output: encode(step.output), error: encode(step.error), startedAt: step.startedAt ? new Date(step.startedAt) : null, completedAt: step.completedAt ? new Date(step.completedAt) : null, durationMs: step.durationMs ?? null }); return step; },
  async updateStep(step) { const db = await database(); await db.update(executionSteps).set({ status: step.status, input: encode(step.input), output: encode(step.output), error: encode(step.error), startedAt: step.startedAt ? new Date(step.startedAt) : null, completedAt: step.completedAt ? new Date(step.completedAt) : null, durationMs: step.durationMs ?? null }).where(eq(executionSteps.id, step.id)); return step; },
  async listSteps(executionId) { const db = await database(); return (await db.select().from(executionSteps).where(eq(executionSteps.executionId, executionId)).orderBy(asc(executionSteps.sequence))).map(mapStep); },
};
