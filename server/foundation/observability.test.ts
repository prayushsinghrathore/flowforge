import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterEach, describe, expect, it } from "vitest";
import { metricsHandler } from "./observability";

const previous = { nodeEnv: process.env.NODE_ENV, token: process.env.FLOWFORGE_METRICS_TOKEN };
afterEach(() => { process.env.NODE_ENV = previous.nodeEnv; if (previous.token === undefined) delete process.env.FLOWFORGE_METRICS_TOKEN; else process.env.FLOWFORGE_METRICS_TOKEN = previous.token; });

describe("production metrics access", () => {
  it("hides metrics unless a long bearer token is configured and presented", async () => {
    process.env.NODE_ENV = "production";
    process.env.FLOWFORGE_METRICS_TOKEN = "a-test-only-token-that-is-at-least-thirty-two-characters";
    const app = express(); app.get("/metrics", metricsHandler);
    const server = createServer(app); await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const hidden = await fetch(`http://127.0.0.1:${port}/metrics`);
      const visible = await fetch(`http://127.0.0.1:${port}/metrics`, { headers: { authorization: `Bearer ${process.env.FLOWFORGE_METRICS_TOKEN}` } });
      expect(hidden.status).toBe(404);
      expect(visible.status).toBe(200);
      expect(await visible.json()).toMatchObject({ service: "flowforge", routes: expect.any(Object) });
    } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
  });
});
