import type { AddressInfo } from "node:net";
import { createServer } from "node:http";
import express, { type Express } from "express";
import { describe, expect, it } from "vitest";
import { identityApiErrorHandler } from "../identity/errorHandler";
import type { OperationsEventInput, OperationsEventWriter } from "../operations/types";
import { credentialReferenceApiErrorHandler, createCredentialReferenceRouter } from "./routes";
import { CredentialReferenceService } from "./service";
import type { CredentialReferenceRepository } from "./repository";
import type { WorkspaceCredentialReference } from "./types";

const workspaceId = "workspace-route";
function repository(): CredentialReferenceRepository & { rows: WorkspaceCredentialReference[] } {
  const rows: WorkspaceCredentialReference[] = [];
  return { rows, list: async space => rows.filter(row => row.workspaceId === space), find: async (space, id) => rows.find(row => row.workspaceId === space && row.id === id), create: async input => { const now = new Date().toISOString(); const reference: WorkspaceCredentialReference = { ...input, status: "approved", createdAt: now, updatedAt: now }; rows.push(reference); return reference; }, setStatus: async (space, id, status) => { const index = rows.findIndex(row => row.workspaceId === space && row.id === id); if (index < 0) return false; rows[index] = { ...rows[index]!, status, updatedAt: new Date().toISOString() }; return true; } };
}
function appWith(events: OperationsEventInput[]) {
  const app = express(); const service = new CredentialReferenceService(repository()); const eventWriter: OperationsEventWriter = { async emit(event) { events.push(event); } };
  app.use(express.json()); app.use("/api/v1/credentials", createCredentialReferenceRouter(service, { guards: [(request, _response, next) => { const role = request.get("x-test-role") as "owner" | "admin" | "editor" | "viewer" | undefined; request.identity = { user: { id: 7 } } as never; request.activeWorkspace = { id: request.get("x-test-workspace") ?? workspaceId, name: "Credentials", slug: "credentials", ownerId: 7, role: role ?? "owner", timezone: "UTC", executionDefaults: "{}", themePreference: "system", createdAt: "2026-08-26T00:00:00.000Z", updatedAt: "2026-08-26T00:00:00.000Z" }; next(); }], eventWriter })); app.use(credentialReferenceApiErrorHandler); app.use(identityApiErrorHandler); return app;
}
async function request(app: Express, method: string, path: string, body?: unknown, role = "owner", activeWorkspace = workspaceId) {
  const server = createServer(app); await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve)); const { port } = server.address() as AddressInfo;
  try { const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), "x-test-role": role, "x-test-workspace": activeWorkspace }, body: body ? JSON.stringify(body) : undefined }); return { status: response.status, body: response.status === 204 ? undefined : await response.json() }; }
  finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

describe("credential-reference routes", () => {
  it("keeps references workspace-scoped, viewable to members, and mutable only by owners", async () => {
    const events: OperationsEventInput[] = []; const app = appWith(events);
    const path = `/api/v1/credentials/workspaces/${workspaceId}/references`;
    expect((await request(app, "GET", path, undefined, "viewer")).status).toBe(200);
    expect((await request(app, "POST", path, { label: "CRM", authorizationScheme: "bearer" }, "editor")).status).toBe(403);
    expect((await request(app, "GET", path, undefined, "viewer", "other-workspace")).status).toBe(403);
    expect((await request(app, "POST", path, { label: "Unsafe", authorizationScheme: "api_key", value: "never-store" })).body).toMatchObject({ error: { code: "CREDENTIAL_REFERENCE_VALIDATION_ERROR", issues: expect.arrayContaining([expect.stringContaining("value cannot be stored")]) } });
    const created = await request(app, "POST", path, { label: "CRM", authorizationScheme: "bearer" });
    expect(created).toMatchObject({ status: 201, body: { reference: { label: "CRM", authorizationScheme: "bearer", status: "approved" } } });
    const id = created.body.reference.id as string;
    expect(events[0]).toMatchObject({ action: "credential_reference.created", resourceType: "credential_reference", metadata: { authorizationScheme: "bearer", status: "approved" } });
    expect(events[0]?.metadata).not.toHaveProperty("value");
    expect((await request(app, "DELETE", `${path}/${id}`)).status).toBe(204);
    expect(events[1]).toMatchObject({ action: "credential_reference.revoked", metadata: { status: "revoked" } });
  });
});
