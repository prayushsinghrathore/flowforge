import { afterEach, describe, expect, it, vi } from "vitest";
import { workflowTriggerApi } from "./triggerApi";

afterEach(() => vi.restoreAllMocks());

describe("workflow trigger API", () => {
  it("creates a webhook and retains the one-time secret only in the create response", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, json: async () => ({ trigger: { id: "trigger-1", type: "webhook" }, secret: "one-time-secret" }) } as Response);
    await expect(workflowTriggerApi.create("workspace-1", "workflow-1", { type: "webhook", name: "Inbound" })).resolves.toMatchObject({ trigger: { id: "trigger-1" }, secret: "one-time-secret" });
    expect(fetchSpy).toHaveBeenCalledWith("/api/v1/workflows/workflow-1/triggers", expect.objectContaining({ method: "POST", credentials: "same-origin", headers: expect.objectContaining({ "content-type": "application/json", "x-flowforge-workspace": "workspace-1" }) }));
  });
});
