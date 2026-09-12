import { describe, expect, it, vi } from "vitest";
import { ExecutionWorker } from "./worker";
import type { DurableExecutionRepository } from "./runtimeRepository";
import type { ExecutionService } from "./service";
import type { DurableQueueJob } from "./runtimeTypes";

const job: DurableQueueJob = { id: "job-1", executionId: "execution-1", workspaceId: "workspace-1", workflowId: "workflow-1", type: "execution", status: "claimed", attempt: 0, maxAttempts: 1, runAfter: "2026-08-26T00:00:00.000Z", leaseOwner: "worker", leaseExpiresAt: "2026-08-26T00:01:00.000Z", createdAt: "2026-08-26T00:00:00.000Z", updatedAt: "2026-08-26T00:00:00.000Z" };
const execution = { id: "execution-1", workflowId: "workflow-1", workflowVersion: "1.0", workspaceId: "workspace-1", status: "queued" as const, input: {}, createdAt: "2026-08-26T00:00:00.000Z" };

describe("Phase 6 execution worker", () => {
  it("claims a queued job, persists running then succeeded state, stores events, and acknowledges work", async () => {
    const runtime = { claim: vi.fn().mockResolvedValue(job), find: vi.fn().mockResolvedValue(execution), transition: vi.fn().mockResolvedValue({ ...execution, status: "running", startedAt: "2026-08-26T00:00:01.000Z" }), appendEvent: vi.fn().mockResolvedValue(undefined), acknowledge: vi.fn().mockResolvedValue(undefined) } as unknown as DurableExecutionRepository;
    const executions = { runPersisted: vi.fn().mockResolvedValue({ execution: { ...execution, status: "succeeded", output: { ok: true } }, steps: [], plan: {}, events: [] }) } as unknown as ExecutionService;
    const worker = new ExecutionWorker(runtime, executions);
    await expect(worker.processOne()).resolves.toBe(true);
    expect(runtime.transition).toHaveBeenCalledWith("workspace-1", "execution-1", "running", expect.anything());
    expect(runtime.transition).toHaveBeenCalledWith("workspace-1", "execution-1", "succeeded", expect.objectContaining({ output: { ok: true } }));
    expect(runtime.acknowledge).toHaveBeenCalledWith("job-1", worker.id, "completed");
    expect(runtime.appendEvent).toHaveBeenCalledWith("workspace-1", "execution-1", expect.objectContaining({ type: "ExecutionStarted" }));
  });

  it("does not execute a cancellation-requested job and transitions it to cancelled safely", async () => {
    const runtime = { claim: vi.fn().mockResolvedValue(job), find: vi.fn().mockResolvedValue({ ...execution, status: "cancelling", cancellationRequested: true }), transition: vi.fn().mockResolvedValue({ ...execution, status: "cancelling" }), appendEvent: vi.fn().mockResolvedValue(undefined), acknowledge: vi.fn().mockResolvedValue(undefined) } as unknown as DurableExecutionRepository;
    const executions = { runPersisted: vi.fn() } as unknown as ExecutionService;
    const worker = new ExecutionWorker(runtime, executions);
    await worker.processOne();
    expect(executions.runPersisted).not.toHaveBeenCalled();
    expect(runtime.transition).toHaveBeenCalledWith("workspace-1", "execution-1", "cancelled", expect.anything());
    expect(runtime.acknowledge).toHaveBeenCalledWith("job-1", worker.id, "completed");
  });
});
