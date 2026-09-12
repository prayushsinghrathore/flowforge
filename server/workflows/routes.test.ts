import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import express, { type Express } from "express";
import type { CanonicalWorkflowDefinition } from "@flowforge/common";
import { describe, expect, it } from "vitest";
import { type WorkflowRepository } from "./repository";
import { createWorkflowRouter } from "./routes";
import { WorkflowService } from "./service";
import { identityApiErrorHandler } from "../identity/errorHandler";

const draft = {
  name: "Support triage",
  description: "Normalize incoming support work.",
  nodes: [
    { id: "start", type: "trigger.manual", category: "trigger", position: { x: 0, y: 0 }, configuration: {} },
    { id: "format", type: "transform.text", category: "data", position: { x: 220, y: 0 }, configuration: {} },
  ],
  edges: [{ id: "start-to-format", source: "start", target: "format" }],
};

const workspaceId = "workspace-test";
function memoryRepository(): WorkflowRepository {
  const records = new Map<string, CanonicalWorkflowDefinition>();
  return {
    list: async space => space === workspaceId ? Array.from(records.values()) : [],
    findById: async (space, id) => space === workspaceId ? records.get(id) : undefined,
    create: async (space, workflow) => { if (space !== workspaceId) throw new Error("unexpected workspace"); records.set(workflow.id, workflow); return workflow; },
    replace: async (space, workflow) => space === workspaceId && records.has(workflow.id) ? (records.set(workflow.id, workflow), workflow) : undefined,
    remove: async (space, id) => space === workspaceId && records.delete(id),
  };
}

function createApp(): Express {
  const app = express();
  app.use(express.json());
  app.use("/api/v1/workflows", createWorkflowRouter(new WorkflowService(memoryRepository()), { guards: [(request, _response, next) => { request.activeWorkspace = { id: workspaceId, name: "Test workshop", slug: "test", ownerId: 1, role: "owner", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }; next(); }] }));
  return app;
}

function tenantRepository(): WorkflowRepository {
  const records = new Map<string, CanonicalWorkflowDefinition>(); const owners = new Map<string, string>();
  return { list: async workspace => Array.from(records.values()).filter(item => owners.get(item.id) === workspace), findById: async (workspace, id) => owners.get(id) === workspace ? records.get(id) : undefined, create: async (workspace, workflow) => { records.set(workflow.id, workflow); owners.set(workflow.id, workspace); return workflow; }, replace: async (workspace, workflow) => owners.get(workflow.id) === workspace ? (records.set(workflow.id, workflow), workflow) : undefined, remove: async (workspace, id) => owners.get(id) === workspace && records.delete(id) };
}

function createTenantApp(): Express {
  const app = express(); app.use(express.json());
  app.use("/api/v1/workflows", createWorkflowRouter(new WorkflowService(tenantRepository()), { guards: [(request, _response, next) => { const id = request.get("x-test-workspace") ?? "workspace-a"; const role = request.get("x-test-role") as "owner" | "admin" | "editor" | "viewer" | undefined; request.activeWorkspace = { id, name: id, slug: id, ownerId: 1, role: role ?? "owner", timezone: "UTC", executionDefaults: "{}", themePreference: "system", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }; next(); }] })); app.use(identityApiErrorHandler); return app;
}

async function apiRequest(app: Express, method: string, path: string, body?: unknown) {
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: response.status === 204 ? undefined : await response.json() };
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

async function tenantRequest(app: Express, method: string, path: string, workspace: string, body?: unknown, role = "owner") {
  const server = createServer(app); await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve)); const { port } = server.address() as AddressInfo;
  try { const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), "x-test-workspace": workspace, "x-test-role": role }, body: body ? JSON.stringify(body) : undefined }); return { status: response.status, body: response.status === 204 ? undefined : await response.json() }; } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

describe("workflow CRUD API", () => {
  it("creates, lists, retrieves, updates, and deletes a canonical workflow", async () => {
    const app = createApp();
    const created = await apiRequest(app, "POST", "/api/v1/workflows", draft);
    expect(created.status).toBe(201);
    expect(created.body.workflow).toMatchObject({ name: "Support triage", schemaVersion: "1.0" });
    const id = created.body.workflow.id as string;

    const listed = await apiRequest(app, "GET", "/api/v1/workflows");
    expect(listed.status).toBe(200);
    expect(listed.body.workflows).toHaveLength(1);

    const fetched = await apiRequest(app, "GET", `/api/v1/workflows/${id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.workflow.id).toBe(id);

    const updated = await apiRequest(app, "PUT", `/api/v1/workflows/${id}`, { ...draft, name: "Escalation triage", viewport: { x: 10, y: 20 } });
    expect(updated.status).toBe(200);
    expect(updated.body.workflow.name).toBe("Escalation triage");
    expect(updated.body.workflow).not.toHaveProperty("viewport");

    const deleted = await apiRequest(app, "DELETE", `/api/v1/workflows/${id}`);
    expect(deleted.status).toBe(204);
    expect((await apiRequest(app, "GET", `/api/v1/workflows/${id}`)).status).toBe(404);
  });

  it("returns validation errors for malformed node and graph structures", async () => {
    const app = createApp();
    const invalidPayloads = [
      { ...draft, nodes: [{ ...draft.nodes[0] }, { ...draft.nodes[0] }], edges: [] },
      { ...draft, edges: [{ id: "missing-source", source: "unknown", target: "format" }] },
      { ...draft, edges: [{ id: "missing-target", source: "start", target: "unknown" }] },
      { ...draft, nodes: [{ ...draft.nodes[0], configuration: { accessToken: "unsafe" } }], edges: [] },
    ];

    for (const invalidPayload of invalidPayloads) {
      const response = await apiRequest(app, "POST", "/api/v1/workflows", invalidPayload);
      expect(response.status).toBe(400);
      expect(response.body.error).toMatchObject({ code: "WORKFLOW_VALIDATION_ERROR" });
      expect(response.body.error.issues.length).toBeGreaterThan(0);
    }
  });

  it("uses the established 404 error shape for missing update and delete targets", async () => {
    const app = createApp();
    const updated = await apiRequest(app, "PUT", "/api/v1/workflows/missing", draft);
    const deleted = await apiRequest(app, "DELETE", "/api/v1/workflows/missing");

    expect(updated).toMatchObject({ status: 404, body: { error: { code: "WORKFLOW_NOT_FOUND" } } });
    expect(deleted).toMatchObject({ status: 404, body: { error: { code: "WORKFLOW_NOT_FOUND" } } });
  });

  it("rejects an invalid update without replacing the persisted canonical workflow", async () => {
    const app = createApp();
    const created = await apiRequest(app, "POST", "/api/v1/workflows", draft);
    const id = created.body.workflow.id as string;

    const invalidUpdate = await apiRequest(app, "PUT", `/api/v1/workflows/${id}`, {
      ...draft,
      edges: [{ id: "dangling", source: "start", target: "not-present" }],
    });

    expect(invalidUpdate).toMatchObject({ status: 400, body: { error: { code: "WORKFLOW_VALIDATION_ERROR" } } });
    expect((await apiRequest(app, "GET", `/api/v1/workflows/${id}`)).body.workflow.name).toBe("Support triage");
  });

  it("prevents direct GET, update, and delete access across workspace boundaries", async () => {
    const app = createTenantApp(); const created = await tenantRequest(app, "POST", "/api/v1/workflows", "workspace-a", draft); const id = created.body.workflow.id as string;
    expect((await tenantRequest(app, "GET", `/api/v1/workflows/${id}`, "workspace-b")).status).toBe(404);
    expect((await tenantRequest(app, "PUT", `/api/v1/workflows/${id}`, "workspace-b", { ...draft, name: "Intrusion" })).status).toBe(404);
    expect((await tenantRequest(app, "DELETE", `/api/v1/workflows/${id}`, "workspace-b")).status).toBe(404);
    expect((await tenantRequest(app, "GET", `/api/v1/workflows/${id}`, "workspace-a")).status).toBe(200);
  });

  it("permits viewers to read but prevents them from changing workflows while editors retain workflow write access", async () => {
    const app = createTenantApp(); const created = await tenantRequest(app, "POST", "/api/v1/workflows", "workspace-a", draft); const id = created.body.workflow.id as string;
    expect((await tenantRequest(app, "GET", `/api/v1/workflows/${id}`, "workspace-a", undefined, "viewer")).status).toBe(200);
    expect(await tenantRequest(app, "PUT", `/api/v1/workflows/${id}`, "workspace-a", draft, "viewer")).toMatchObject({ status: 403, body: { error: { code: "WORKSPACE_PERMISSION_DENIED" } } });
    expect((await tenantRequest(app, "PUT", `/api/v1/workflows/${id}`, "workspace-a", { ...draft, name: "Editor edit" }, "editor")).status).toBe(200);
  });
});
