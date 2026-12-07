import { describe, expect, it } from "vitest";
import { InMemoryExecutionRuntimeRepository } from "./runtimeRepository";

const queuedRequest = { workspaceId: "workspace", workflowId: "workflow", actorUserId: 1, input: {}, workflowVersion: "1", workflowSnapshot: {}, inputFingerprint: "fingerprint", maxAttempts: 2 };

describe("local execution runtime", () => {
  it("does not claim delayed retries before their scheduled time", async () => {
    const runtime = new InMemoryExecutionRuntimeRepository();
    const execution = await runtime.createQueued(queuedRequest);
    const jobId = await runtime.enqueue({ executionId: execution.id, workspaceId: "workspace", workflowId: "workflow", type: "retry", attempt: 1, maxAttempts: 2, runAfter: new Date(Date.now() + 60_000).toISOString() });

    expect(await runtime.claim("worker", 5_000)).toMatchObject({ executionId: execution.id, type: "execution" });
    expect(await runtime.claim("worker", 5_000)).toBeUndefined();
    expect((await runtime.events("workspace", execution.id)).length).toBeGreaterThan(0);
    expect(jobId).toEqual(expect.any(String));
  });

  it("recovers an expired worker lease and records the recovery event", async () => {
    const runtime = new InMemoryExecutionRuntimeRepository();
    const execution = await runtime.createQueued(queuedRequest);
    const job = await runtime.claim("worker-a", 1);
    expect(job).toBeDefined();
    await runtime.transition("workspace", execution.id, "running");
    await new Promise(resolve => setTimeout(resolve, 5));

    expect(await runtime.recoverStale()).toBe(1);
    expect(await runtime.find("workspace", execution.id)).toMatchObject({ status: "queued" });
    expect(await runtime.claim("worker-b", 5_000)).toMatchObject({ executionId: execution.id, leaseOwner: "worker-b" });
    expect(await runtime.events("workspace", execution.id)).toEqual(expect.arrayContaining([expect.objectContaining({ type: "ExecutionRecovered" })]));
  });

  it("returns an execution to queued state while honoring retry backoff", async () => {
    const runtime = new InMemoryExecutionRuntimeRepository();
    const execution = await runtime.createQueued(queuedRequest);
    await runtime.claim("worker", 5_000);
    await runtime.transition("workspace", execution.id, "running");
    const retry = await runtime.scheduleRetry("workspace", execution.id, "worker", 1, 2, 30, { code: "TRANSIENT", message: "Try again" });
    expect(retry).toMatchObject({ status: "queued", currentAttempt: 1, error: { code: "TRANSIENT" } });
    expect(await runtime.claim("worker", 5_000)).toBeUndefined();
    await new Promise(resolve => setTimeout(resolve, 40));
    expect(await runtime.claim("worker", 5_000)).toMatchObject({ executionId: execution.id, type: "retry", attempt: 1 });
  });
});
