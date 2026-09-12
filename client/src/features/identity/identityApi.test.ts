import { afterEach, describe, expect, it, vi } from "vitest";
import { IdentityApiError, identityApi, workspaceHeaders } from "./identityApi";

afterEach(() => vi.restoreAllMocks());

describe("identity API client", () => {
  it("sends same-origin credentialed login and workspace-create requests", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, status: 200, json: async () => ({ user: { id: 1, email: "ada@example.com" }, workspaces: [] }) } as Response);
    await identityApi.login({ email: "ada@example.com", password: "CorrectHorseBatteryStaple!42" });
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/auth/login", expect.objectContaining({ method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "ada@example.com", password: "CorrectHorseBatteryStaple!42" }) }));
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ workspace: { id: "workspace-a" } }) } as Response);
    await identityApi.createWorkspace("Ada's workshop");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/v1/workspaces", expect.objectContaining({ method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Ada's workshop" }) }));
  });

  it("returns structured identity errors and never treats local preference as authorization", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: { message: "Authentication required", issues: ["sign in"] } }) } as Response);
    await expect(identityApi.me()).rejects.toMatchObject<Partial<IdentityApiError> & { name: string }>({ name: "IdentityApiError", status: 401, issues: ["sign in"] });
    expect(workspaceHeaders("workspace-a", true)).toEqual({ "content-type": "application/json", "x-flowforge-workspace": "workspace-a" });
  });

  it("uses the protected collaboration API surface for invitations and membership administration", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, status: 201, json: async () => ({ invitation: { id: "invite-a" }, delivery: { mode: "development-preview", token: "opaque-token" } }) } as Response);
    await identityApi.invite("workspace-a", { email: "member@example.com", role: "editor" });
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/workspaces/workspace-a/invitations", expect.objectContaining({ method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "member@example.com", role: "editor" }) }));
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ members: [] }) } as Response);
    await identityApi.changeMemberRole("workspace-a", "member-a", "viewer");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/v1/workspaces/workspace-a/members/member-a", expect.objectContaining({ method: "PATCH", credentials: "same-origin", body: JSON.stringify({ role: "viewer" }) }));
  });
});
