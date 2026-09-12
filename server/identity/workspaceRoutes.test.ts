import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import express, { type Express } from "express";
import { describe, expect, it } from "vitest";
import { identityApiErrorHandler } from "./errorHandler";
import { WorkspaceForbiddenError } from "./errors";
import { type IdentityService } from "./service";
import { createWorkspaceRouter } from "./workspaceRoutes";
import type { OperationEventInput, OperationsEventWriter } from "../operations/types";

const foreign = "workspace-foreign";
const owner = "workspace-owner";
function securityService() {
  const requireOwner = (workspaceId: string) => { if (workspaceId !== owner) throw new WorkspaceForbiddenError(); };
  return {
    listMembers: async (_userId: number, workspaceId: string) => { requireOwner(workspaceId); return []; },
    listInvitations: async (_userId: number, workspaceId: string) => { requireOwner(workspaceId); return []; },
    createInvitation: async (_userId: number, workspaceId: string) => { requireOwner(workspaceId); return { invitation: {}, token: "opaque" }; },
    revokeInvitation: async (_userId: number, workspaceId: string) => { requireOwner(workspaceId); },
    resendInvitation: async (_userId: number, workspaceId: string) => { requireOwner(workspaceId); return { invitation: {}, token: "opaque" }; },
    updateWorkspaceSettings: async (_userId: number, workspaceId: string) => { requireOwner(workspaceId); return {}; },
    transferOwnership: async (_userId: number, workspaceId: string) => { requireOwner(workspaceId); return {}; },
  } as unknown as IdentityService;
}
function app(): Express { const value = express(); value.use(express.json()); value.use("/api/v1/workspaces", createWorkspaceRouter(securityService(), { guards: [(request, _response, next) => { request.identity = { user: { id: 7 } } as never; next(); }] })); value.use(identityApiErrorHandler); return value; }
async function request(method: string, path: string) { const value = app(); const server = createServer(value); await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve)); const { port } = server.address() as AddressInfo; try { const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "content-type": "application/json" }, body: method === "GET" ? undefined : "{}" }); return { status: response.status, body: await response.json() }; } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); } }

describe("workspace collaboration route isolation", () => {
  it("denies foreign workspace member, invitation, settings, and ownership operations", async () => {
    for (const [method, path] of [["GET", `/api/v1/workspaces/${foreign}/members`], ["GET", `/api/v1/workspaces/${foreign}/invitations`], ["POST", `/api/v1/workspaces/${foreign}/invitations`], ["POST", `/api/v1/workspaces/${foreign}/invitations/invitation-a/revoke`], ["POST", `/api/v1/workspaces/${foreign}/invitations/invitation-a/resend`], ["PATCH", `/api/v1/workspaces/${foreign}/settings`], ["POST", `/api/v1/workspaces/${foreign}/ownership-transfer`]] as const) {
      await expect(request(method, path)).resolves.toMatchObject({ status: 403, body: { error: { code: "WORKSPACE_FORBIDDEN" } } });
    }
  });

  it("emits a post-success invitation audit event without the opaque delivery token", async () => {
    const events: OperationEventInput[] = [];
    const writer: OperationsEventWriter = { async emit(event) { events.push(event); } };
    const value = express();
    value.use(express.json());
    value.use("/api/v1/workspaces", createWorkspaceRouter(securityService(), { guards: [(request, _response, next) => { request.identity = { user: { id: 7 } } as never; next(); }], eventWriter: writer }));
    const server = createServer(value);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/v1/workspaces/${owner}/invitations`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "member@example.test", role: "viewer" }) });
      expect(response.status).toBe(201);
    } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ workspaceId: owner, actorUserId: 7, action: "invitation.created", resourceType: "invitation" });
    expect(JSON.stringify(events[0])).not.toContain("opaque");
  });
});
