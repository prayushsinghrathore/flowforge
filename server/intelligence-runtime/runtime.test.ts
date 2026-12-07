import { describe, expect, it, vi } from "vitest";
import { createRuntimeVariables } from "../ai-runtime/variables";
import { intelligenceRuntimeFor } from "./runtime";

const context = (type: Parameters<typeof intelligenceRuntimeFor>[0], configuration: Record<string, unknown>, variables = createRuntimeVariables({ customer: { name: "Ada", tier: "gold" }, items: [{ id: 1 }, { id: 2 }], payload: { firstName: "Ada", obsolete: true, note: "a,b" } }), memory: Record<string, Record<string, unknown>> = {}) => ({ executionId: "run-intelligence", workflowId: "workflow-intelligence", dryRun: true, sequence: 1, variables, memory: { nodeResults: memory }, node: { id: "node-intelligence", type, category: type.startsWith("integration") ? "integration" as const : type.startsWith("transform") ? "data" as const : "logic" as const, position: { x: 0, y: 0 }, configuration } });

describe("Phase 5B intelligence runtimes", () => {
  it("evaluates decision and switch branches using immutable runtime variables", async () => {
    const decision = await intelligenceRuntimeFor("logic.decision")!.dryRun(context("logic.decision", { leftExpression: "customer.tier", operator: "equals", rightExpression: "gold", trueBranch: "priority", defaultBranch: "standard" }));
    const named = await intelligenceRuntimeFor("logic.decision")!.dryRun(context("logic.decision", { leftExpression: "customer.tier", operator: "equals", rightExpression: "bronze", branches: JSON.stringify([{ name: "vip", operator: "equals", rightExpression: "gold" }]), defaultBranch: "default" }));
    const switched = await intelligenceRuntimeFor("logic.switch")!.dryRun(context("logic.switch", { expression: "customer.tier", cases: JSON.stringify([{ name: "premium", value: "gold" }]), defaultBranch: "default" }));
    expect(decision.output).toMatchObject({ decision: true, branch: "priority" }); expect(named.output).toMatchObject({ decision: true, branch: "vip", branchRules: 1 }); expect(switched.output).toMatchObject({ branch: "premium", matched: true });
  });

  it("performs deterministic JSON transformation operations and reports invalid paths safely", async () => {
    const runtime = intelligenceRuntimeFor("transform.json")!;
    const transformed = await runtime.dryRun(context("transform.json", { sourceExpression: "payload", operations: JSON.stringify([{ op: "rename", from: "firstName", to: "profile.name" }, { op: "remove", path: "obsolete" }, { op: "split", path: "note", separator: "," }, { op: "set", path: "label", value: "Hello {{customer.name}}" }, { op: "coalesce", paths: ["missing", "profile.name"], path: "profile.displayName" }, { op: "append", path: "profile.tags", value: ["flowforge", "deterministic"] }]) }));
    expect(transformed.output).toMatchObject({ transformed: { profile: { name: "Ada", displayName: "Ada", tags: ["flowforge", "deterministic"] }, note: ["a", "b"], label: "Hello Ada" }, operations: 6 });
    expect(runtime.validate(context("transform.json", { operations: "not-json" }).node)).toEqual(expect.arrayContaining([expect.objectContaining({ code: "TRANSFORM_OPERATIONS_INVALID" })]));
  });

  it("simulates a credential-free HTTP request, delay, and retry schedule without network or waiting", async () => {
    const http = await intelligenceRuntimeFor("integration.http")!.dryRun(context("integration.http", { method: "POST", url: "https://example.test/api", query: JSON.stringify({ customer: "{{customer.name}}" }), headers: JSON.stringify({ "x-mode": "dry-run" }), body: "Hello {{customer.name}}", timeoutMs: 25, mockStatus: 202, mockResponseHeaders: JSON.stringify({ "x-scenario": "{{customer.tier}}" }), mockResponseBody: JSON.stringify({ accepted: true, customer: "{{customer.name}}" }) }));
    const delay = await intelligenceRuntimeFor("flow.delay")!.dryRun(context("flow.delay", { duration: "PT2S", unit: "seconds" }));
    const retry = await intelligenceRuntimeFor("flow.retry")!.dryRun(context("flow.retry", { maxRetries: 3, backoff: "exponential", baseDelayMs: 100, maxDelayMs: 250, jitterPercent: 10 }));
    expect(http.output).toMatchObject({ request: { method: "POST", url: expect.stringContaining("customer=Ada") }, response: { status: 202, headers: { "x-scenario": "gold" }, body: { accepted: true, customer: "Ada" } }, mockResponseConfigured: true }); expect(http.metadata.simulatedLatencyMs).toBe(25); expect(delay.output).toMatchObject({ delayed: true, simulatedDurationMs: 2000, skippedWait: true }); expect(retry.output).toMatchObject({ retry: { scheduleMs: expect.any(Array), jitterPercent: 10, simulated: true } }); expect((retry.output.retry as { scheduleMs: number[] }).scheduleMs).toHaveLength(3);
  });

  it("executes live HTTPS requests outside dry-run and redacts sensitive headers", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ accepted: true }), { status: 201, headers: { "content-type": "application/json", "x-request-id": "request-1" } }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("FLOWFORGE_CREDENTIAL_VENDOR_TOKEN", "test-only-provider-secret");
    try {
      const liveContext = { ...context("integration.http", { method: "POST", url: "https://api.example.test/events", query: JSON.stringify({ customer: "{{customer.name}}", access_token: "query-secret" }), headers: JSON.stringify({ Authorization: "Bearer inline-secret", "x-mode": "live" }), credentialReferenceId: "vendor-token", body: JSON.stringify({ name: "{{customer.name}}" }), timeoutMs: 1000 }), dryRun: false };
      const live = await intelligenceRuntimeFor("integration.http")!.execute(liveContext);
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(String(fetchMock.mock.calls[0]?.[0])).toBe("https://api.example.test/events?customer=Ada&access_token=query-secret");
      expect((fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>).authorization).toBe("Bearer test-only-provider-secret");
      expect(live.output).toMatchObject({ live: true, response: { status: 201, ok: true, body: { accepted: true } }, request: { url: "https://api.example.test/events?customer=Ada&access_token=%5Bredacted%5D", headers: { authorization: "[redacted]", "x-mode": "live" } } });
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("blocks inline credentials, private integration targets, and redirects", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 302, headers: { location: "https://other.example.test/" } }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("FLOWFORGE_CREDENTIAL_VENDOR_TOKEN", "test-only-provider-secret");
    try {
      const inline = { ...context("integration.http", { method: "GET", url: "https://api.example.test/data", headers: JSON.stringify({ authorization: "Bearer inline" }) }), dryRun: false };
      await expect(intelligenceRuntimeFor("integration.http")!.execute(inline)).rejects.toMatchObject({ code: "HTTP_CREDENTIAL_REFERENCE_REQUIRED" });
      const privateTarget = { ...context("integration.http", { method: "GET", url: "https://[::ffff:127.0.0.1]/", credentialReferenceId: "vendor-token" }), dryRun: false };
      await expect(intelligenceRuntimeFor("integration.http")!.execute(privateTarget)).rejects.toMatchObject({ code: "HTTP_TARGET_BLOCKED" });
      const redirect = { ...context("integration.http", { method: "GET", url: "https://api.example.test/data", credentialReferenceId: "vendor-token" }), dryRun: false };
      await expect(intelligenceRuntimeFor("integration.http")!.execute(redirect)).rejects.toMatchObject({ code: "HTTP_REDIRECT_BLOCKED" });
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(fetchMock.mock.calls[0]?.[1]?.redirect).toBe("manual");
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("bounds loop iteration and deterministically merges available path outputs", async () => {
    const loop = await intelligenceRuntimeFor("flow.loop")!.dryRun(context("flow.loop", { itemsExpression: "items", maxIterations: 1 }));
    const merge = await intelligenceRuntimeFor("flow.merge")!.dryRun(context("flow.merge", { strategy: "mergeObjects", inputNodeIds: JSON.stringify(["right", "left"]) }, createRuntimeVariables({}), { ignored: { ignored: true }, left: { customer: "Ada", same: "left" }, right: { order: 3, same: "right" } }));
    expect(loop.output).toMatchObject({ loop: { count: 1, sourceLength: 2, truncated: true, iterations: [{ index: 0, item: { id: 1 } }] } }); expect(merge.output).toMatchObject({ merge: { inputCount: 2, sourceNodeIds: ["right", "left"], output: { customer: "Ada", order: 3, same: "left" } } });
  });

  it("rejects invalid HTTP URLs, retry policies, loop limits, merge strategies, and decision regexes", () => {
    expect(intelligenceRuntimeFor("integration.http")!.validate(context("integration.http", { method: "GET", url: "ftp://user:pass@example.test", timeoutMs: 1 }).node)).toEqual(expect.arrayContaining([expect.objectContaining({ code: "HTTP_URL_INVALID" })]));
    expect(intelligenceRuntimeFor("flow.retry")!.validate(context("flow.retry", { maxRetries: 11, backoff: "random" }).node)).toHaveLength(1);
    expect(intelligenceRuntimeFor("flow.retry")!.validate(context("flow.retry", { maxRetries: 1, backoff: "linear", jitterPercent: 51 }).node)).toEqual(expect.arrayContaining([expect.objectContaining({ code: "RETRY_JITTER_INVALID" })]));
    expect(intelligenceRuntimeFor("integration.http")!.validate(context("integration.http", { method: "GET", url: "https://example.test", timeoutMs: 1, mockStatus: 600 }).node)).toEqual(expect.arrayContaining([expect.objectContaining({ code: "HTTP_MOCK_STATUS_INVALID" })]));
    expect(intelligenceRuntimeFor("flow.loop")!.validate(context("flow.loop", { itemsExpression: "items", maxIterations: 0 }).node)).toHaveLength(1);
    expect(intelligenceRuntimeFor("flow.merge")!.validate(context("flow.merge", { strategy: "unknown" }).node)).toHaveLength(1);
    expect(intelligenceRuntimeFor("flow.merge")!.validate(context("flow.merge", { strategy: "mergeObjects", inputNodeIds: JSON.stringify(["left"]) }).node)).toEqual(expect.arrayContaining([expect.objectContaining({ code: "MERGE_INPUT_SELECTION_INVALID" })]));
    expect(intelligenceRuntimeFor("logic.decision")!.validate(context("logic.decision", { leftExpression: "customer.name", operator: "regex", rightExpression: "[" }).node)).toEqual(expect.arrayContaining([expect.objectContaining({ code: "DECISION_REGEX_INVALID" })]));
  });
});
