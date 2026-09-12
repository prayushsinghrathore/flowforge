import type { ExecutionIssue, ExecutionPayload, ExecutionStatus, RuntimeEvent, WorkflowExecution } from "@flowforge/common";

export type QueueJobStatus = "queued" | "claimed" | "completed" | "failed" | "dead";
export type QueueJobType = "execution" | "retry";
export interface DurableQueueJob { readonly id: string; readonly executionId: string; readonly workspaceId: string; readonly workflowId: string; readonly type: QueueJobType; readonly status: QueueJobStatus; readonly attempt: number; readonly maxAttempts: number; readonly runAfter: string; readonly leaseOwner?: string; readonly leaseExpiresAt?: string; readonly lastError?: string; readonly createdAt: string; readonly updatedAt: string; }
export interface ExecutionEventRecord extends RuntimeEvent { readonly id: string; readonly workspaceId: string; readonly sequence: number; }
export interface ExecutionStartRequest { readonly workspaceId: string; readonly workflowId: string; readonly actorUserId: number; readonly input: ExecutionPayload; readonly workflowVersion: string; readonly workflowSnapshot: ExecutionPayload; readonly idempotencyKey?: string; readonly inputFingerprint: string; readonly maxAttempts: number; readonly queueType?: QueueJobType; readonly triggerType?: string; readonly eventData?: ExecutionPayload; }
export interface ExecutionControlResult { readonly execution: WorkflowExecution; readonly changed: boolean; }
export const nowIso = () => new Date().toISOString();
export const safeIssue = (code: string, message: string): ExecutionIssue => ({ code, message });
