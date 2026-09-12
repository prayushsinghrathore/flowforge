import { describe, expect, it } from "vitest";

describe("task-owner Anthropic connector readiness", () => {
  it("uses the server-only credential against the official Models endpoint without exposing the provider payload", async () => {
    const key = process.env.ANTHROPIC_API_KEY;
    expect(key).toBeTruthy();
    const response = await fetch("https://api.anthropic.com/v1/models?limit=1", { headers: { "x-api-key": key!, "anthropic-version": "2023-06-01" } });
    expect(response.status).toBe(200);
  }, 20_000);
});
