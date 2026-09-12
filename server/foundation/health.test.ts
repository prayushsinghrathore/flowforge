import { describe, expect, it, vi } from "vitest";
import { healthHandler, healthPayload } from "./health";

describe("FlowForge Phase 0 health boundary", () => {
  it("creates a versioned runtime health payload", () => {
    const payload = healthPayload();

    expect(payload).toMatchObject({
      status: "ok",
      service: "flowforge",
      apiVersion: "v1",
      phase: 3,
    });
    expect(new Date(payload.timestamp).toString()).not.toBe("Invalid Date");
  });

  it("sends the payload through the Express handler", () => {
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));

    healthHandler({} as never, { status } as never, vi.fn());

    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ service: "flowforge" }));
  });
});
