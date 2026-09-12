import { describe, expect, it } from "vitest";
import { assertExecutionTransition, ExecutionTransitionError, isTerminalExecution } from "./lifecycle";

describe("Phase 6 execution lifecycle", () => {
  it("allows the durable queued, retry, cancellation, recovery, and terminal transitions", () => {
    expect(() => assertExecutionTransition("pending", "queued")).not.toThrow();
    expect(() => assertExecutionTransition("queued", "running")).not.toThrow();
    expect(() => assertExecutionTransition("running", "retrying")).not.toThrow();
    expect(() => assertExecutionTransition("retrying", "queued")).not.toThrow();
    expect(() => assertExecutionTransition("running", "cancelling")).not.toThrow();
    expect(() => assertExecutionTransition("cancelling", "cancelled")).not.toThrow();
    expect(() => assertExecutionTransition("running", "stalled")).not.toThrow();
    expect(() => assertExecutionTransition("stalled", "queued")).not.toThrow();
  });
  it("rejects reactivation of terminal executions and unrelated lifecycle jumps", () => {
    expect(() => assertExecutionTransition("succeeded", "running")).toThrow(ExecutionTransitionError);
    expect(() => assertExecutionTransition("failed", "queued")).toThrow(ExecutionTransitionError);
    expect(() => assertExecutionTransition("pending", "succeeded")).toThrow(ExecutionTransitionError);
    expect(isTerminalExecution("succeeded")).toBe(true);
    expect(isTerminalExecution("failed")).toBe(true);
    expect(isTerminalExecution("cancelled")).toBe(true);
    expect(isTerminalExecution("retrying")).toBe(false);
  });
});
