import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RuntimeWorkbench } from "./WorkflowEditorPage";

(globalThis as typeof globalThis & { React: typeof React }).React = React;

describe("Phase 5A.2 runtime workbench", () => {
  it("renders streamed timeline and final prompt, variables, provider, token, duration, and structured validation details", () => {
    const markup = renderToStaticMarkup(createElement(RuntimeWorkbench, { events: [{ type: "StreamingStarted", executionId: "run-a", nodeId: "llm", at: "2026-08-26T00:00:00.000Z" }, { type: "ChunkReceived", executionId: "run-a", nodeId: "llm", at: "2026-08-26T00:00:00.001Z", data: { chunk: "Hello" } }, { type: "ValidationSucceeded", executionId: "run-a", nodeId: "llm", at: "2026-08-26T00:00:00.002Z" }], steps: [{ id: "step-a", executionId: "run-a", nodeId: "llm", nodeType: "ai.llm", status: "succeeded", sequence: 1, durationMs: 24, output: { completion: "{\"name\":\"Ada\"}", runtime: { renderedPrompt: { userPrompt: "Customer Ada" }, variables: { customer: { name: "Ada" } }, metadata: { estimatedInputTokens: 7, estimatedOutputTokens: 8 }, structuredOutput: { enabled: true, valid: true, schema: { type: "object" } } } } }] }));
    expect(markup).toContain("LIVE RUNTIME TIMELINE"); expect(markup).toContain("StreamingStarted"); expect(markup).toContain("ChunkReceived"); expect(markup).toContain("FINAL DEBUG PAYLOAD"); expect(markup).toContain("Customer Ada"); expect(markup).toContain("estimatedInputTokens"); expect(markup).toContain("JSON validation"); expect(markup).toContain("24 ms");
  });

  it("renders deterministic Phase 5B decision, branch, mock HTTP, loop, delay, retry, and merge diagnostics from protected execution history", () => {
    const markup = renderToStaticMarkup(createElement(RuntimeWorkbench, { events: [{ type: "ExecutionCompleted", executionId: "run-b", at: "2026-08-26T00:00:01.000Z" }], steps: [
      { id: "decision", executionId: "run-b", nodeId: "decision", nodeType: "logic.decision", status: "succeeded", sequence: 1, durationMs: 0, output: { decision: true, branch: "approved" } },
      { id: "transform", executionId: "run-b", nodeId: "transform", nodeType: "transform.json", status: "succeeded", sequence: 2, durationMs: 0, output: { operations: 2, transformed: { customer: { name: "Ada" }, tags: ["priority"] } } },
      { id: "http", executionId: "run-b", nodeId: "http", nodeType: "integration.http", status: "succeeded", sequence: 3, durationMs: 25, output: { mockResponseConfigured: true, response: { status: 202, headers: { "x-flowforge-mock": "true" } } } },
      { id: "loop", executionId: "run-b", nodeId: "loop", nodeType: "flow.loop", status: "succeeded", sequence: 3, durationMs: 0, output: { loop: { count: 2, truncated: true } } },
      { id: "delay", executionId: "run-b", nodeId: "delay", nodeType: "flow.delay", status: "succeeded", sequence: 4, durationMs: 2000, output: { skippedWait: true, simulatedDurationMs: 2000 } },
      { id: "retry", executionId: "run-b", nodeId: "retry", nodeType: "flow.retry", status: "succeeded", sequence: 5, durationMs: 30, output: { retry: { scheduleMs: [10, 20], jitterPercent: 15 } } },
      { id: "merge", executionId: "run-b", nodeId: "merge", nodeType: "flow.merge", status: "succeeded", sequence: 6, durationMs: 0, output: { merge: { strategy: "mergeObjects", inputCount: 2, sourceNodeIds: ["transform", "http"] } } },
    ] }));
    expect(markup).toContain("logic.decision"); expect(markup).toContain("approved"); expect(markup).toContain("Operations"); expect(markup).toContain("2 fields"); expect(markup).toContain("Mock status"); expect(markup).toContain("Configured scenario"); expect(markup).toContain("Jitter"); expect(markup).toContain("15% deterministic"); expect(markup).toContain("Sources"); expect(markup).toContain("transform, http"); expect(markup).toContain("truncated"); expect(markup).toContain("skippedWait"); expect(markup).toContain("scheduleMs"); expect(markup).toContain("mergeObjects"); expect(markup).toContain("2000 ms");
  });
});
