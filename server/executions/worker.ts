import { randomUUID } from "crypto";
import { ExecutionService } from "./service";
import { executionRuntimeRepository, type DurableExecutionRepository, type InMemoryExecutionRuntimeRepository } from "./runtimeRepository";
import type { RuntimeEvent, WorkflowExecution } from "@flowforge/common";

const LEASE_MS = 120_000;

export class ExecutionWorker {
  readonly id = process.env.FLOWFORGE_WORKER_ID || `flowforge-${randomUUID()}`;
  private active = false;
  private lastRecoveryAt = 0;
  constructor(private readonly runtime: DurableExecutionRepository | InMemoryExecutionRuntimeRepository = executionRuntimeRepository, private readonly executions = new ExecutionService()) {}

  async processOne() {
    const job = await this.runtime.claim(this.id, LEASE_MS);
    if (!job) return false;
    const execution = await this.runtime.find(job.workspaceId, job.executionId);
    if (!execution || execution.status === "succeeded" || execution.status === "failed" || execution.status === "cancelled") { await this.runtime.acknowledge(job.id, this.id, "completed"); return true; }
    if (execution.cancellationRequested || execution.status === "cancelling") { await this.finishCancelled(job.workspaceId, execution); await this.runtime.acknowledge(job.id, this.id, "completed"); return true; }
    const running = await this.runtime.transition(job.workspaceId, execution.id, "running", { startedAt: new Date().toISOString(), lastHeartbeatAt: new Date().toISOString() });
    if (!running) { await this.runtime.acknowledge(job.id, this.id, "failed", "Execution disappeared before claim"); return true; }
    await this.emit(job.workspaceId, running.id, { type: "ExecutionStarted", executionId: running.id, at: new Date().toISOString(), data: { workerId: this.id, attempt: job.attempt } });
    const heartbeat = setInterval(() => { void this.runtime.heartbeat(job.workspaceId, running.id, job.id, this.id, LEASE_MS).catch(() => undefined); }, Math.floor(LEASE_MS / 3));
    try {
      const result = await this.executions.runPersisted(job.workspaceId, running, { emit: event => { void this.emit(job.workspaceId, running.id, event); } }, async () => Boolean((await this.runtime.find(job.workspaceId, running.id))?.cancellationRequested));
      if (result.execution.status === "cancelled") await this.finishCancelled(job.workspaceId, running);
      else if (result.execution.status === "failed" && job.attempt + 1 < job.maxAttempts && result.execution.error && retryable(result.execution.error.code)) { const delayMs = Math.min(30_000, 1000 * 2 ** job.attempt); await this.runtime.scheduleRetry(job.workspaceId, running.id, this.id, job.attempt + 1, job.maxAttempts, delayMs, result.execution.error); await this.emit(job.workspaceId, running.id, { type: "ExecutionRetrying", executionId: running.id, at: new Date().toISOString(), data: { attempt: job.attempt + 1, delayMs } }); }
      else if (result.execution.status === "failed") await this.runtime.transition(job.workspaceId, running.id, "failed", { output: result.execution.output, error: result.execution.error, completedAt: new Date().toISOString() });
      else await this.runtime.transition(job.workspaceId, running.id, "succeeded", { output: result.execution.output, completedAt: new Date().toISOString() });
      await this.runtime.acknowledge(job.id, this.id, "completed");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Worker execution failed";
      await this.runtime.transition(job.workspaceId, running.id, "failed", { error: { code: "EXECUTION_WORKER_FAILED", message }, completedAt: new Date().toISOString() });
      await this.emit(job.workspaceId, running.id, { type: "ExecutionFailed", executionId: running.id, at: new Date().toISOString(), data: { code: "EXECUTION_WORKER_FAILED" } });
      await this.runtime.acknowledge(job.id, this.id, "failed", message);
    } finally { clearInterval(heartbeat); }
    return true;
  }

  async drain(limit = 8) { let processed = 0; while (processed < limit && await this.processOne()) processed += 1; return processed; }
  start(intervalMs = 750) { if (this.active) return; this.active = true; const poll = async () => { if (!this.active) return; let processed = 0; try { if (Date.now() - this.lastRecoveryAt >= 30_000) { await this.runtime.recoverStale(); this.lastRecoveryAt = Date.now(); } processed = await this.drain(); } catch (error) { console.error("[ExecutionWorker] poll failed", error); } finally { if (this.active) setTimeout(poll, processed >= 8 ? 0 : intervalMs); } }; void poll(); }
  stop() { this.active = false; }
  private async finishCancelled(workspaceId: string, execution: WorkflowExecution) { const current = execution.status === "cancelling" ? execution : await this.runtime.transition(workspaceId, execution.id, "cancelling"); if (!current) return; await this.runtime.transition(workspaceId, execution.id, "cancelled", { completedAt: new Date().toISOString() }); await this.emit(workspaceId, execution.id, { type: "ExecutionCancelled", executionId: execution.id, at: new Date().toISOString(), data: { workerId: this.id } }); }
  private async emit(workspaceId: string, executionId: string, event: RuntimeEvent) { await this.runtime.appendEvent(workspaceId, executionId, event); }
}

function retryable(code: string) { return !["WORKFLOW_EXECUTION_INVALID", "EXECUTION_NOT_FOUND", "EXECUTION_INPUT_INVALID", "AI_STRUCTURED_SCHEMA_INVALID", "AI_PROVIDER_DISABLED", "AI_PROVIDER_MODEL_UNKNOWN", "RUNTIME_VARIABLE_INVALID"].includes(code); }
