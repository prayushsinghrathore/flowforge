import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import express, { type Express } from "express";
import type { CanonicalWorkflowDefinition } from "@flowforge/common";
import { describe, expect, it } from "vitest";
import { createExecutionRouter } from "../executions/routes";
import { type ExecutionService } from "../executions/service";
import { createWorkflowRouter } from "../workflows/routes";
import { type WorkflowRepository } from "../workflows/repository";
import { WorkflowService } from "../workflows/service";
import type { OperationEventInput, OperationsEventWriter } from "./types";

const workspaceId = "workspace-events";
const draft = { name: "Event workflow", nodes: [{ id: "start", type: "trigger.manual", category: "trigger", position: { x: 0, y: 0 }, configuration: {} }], edges: [] };

function memoryWorkflowRepository(): WorkflowRepository {
  const values = new Map<string, CanonicalWorkflowDefinition>();
  return { list: async () => Array.from(values.values()), findById: async (_space, id) => values.get(id), create: async (_space, workflow) => (values.set(workflow.id, workflow), workflow), replace: async (_space, workflow) => (values.set(workflow.id, workflow), workflow), remove: async (_space, id) => values.delete(id) };
}

function eventWriter(events: OperationEventInput[]): OperationsEventWriter { return { async emit(event) { events.push(event); } }; }

function appWith(router: ReturnType<typeof createWorkflowRouter> | ReturnType<typeof createExecutionRouter>): Express {
  const app = express();
  app.use(express.json());
  app.use("/api/v1", (request, _response, next) => { request.identity = { user: { id: 42 } } as never; request.activeWorkspace = { id: workspaceId, name: "Events", slug: "events", ownerId: 42, role: "owner", timezone: "UTC", executionDefaults: "{}", themePreference: "system", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }; next(); }, router);
  return app;
}

async function post(app: Express, path: string, body: unknown) {
  const server = createServer(app); await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve)); const { port } = server.address() as AddressInfo;
  try { return await fetch(`http://127.0.0.1:${port}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

describe("Phase 4B real operation event emission", () => {
  it("emits an audit event only after a workflow mutation succeeds", async () => {
    const events: OperationEventInput[] = [];
    const app = appWith(createWorkflowRouter(new WorkflowService(memoryWorkflowRepository()), { guards: [(request, _response, next) => { request.identity = { user: { id: 42 } } as never; request.activeWorkspace = { id: workspaceId, name: "Events", slug: "events", ownerId: 42, role: "owner", timezone: "UTC", executionDefaults: "{}", themePreference: "system", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }; next(); }], eventWriter: eventWriter(events) }));
    expect((await post(app, "/api/v1", draft)).status).toBe(201);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ workspaceId, actorUserId: 42, action: "workflow.created", resourceType: "workflow", metadata: { name: "Event workflow" } });
  });

  it("emits a safe execution-queued audit event only after a durable execution record is accepted", async () => {
    const events: OperationEventInput[] = [];
    const executionService = { plan: async (_space: string, id: string) => ({ workflowId: id, workflowVersion: "1.0", orderedSteps: [], validation: { valid: true, errors: [], warnings: [] } }) } as unknown as ExecutionService;
    const app = appWith(createExecutionRouter(executionService, { guards: [(request, _response, next) => { request.identity = { user: { id: 42 } } as never; request.activeWorkspace = { id: workspaceId, name: "Events", slug: "events", ownerId: 42, role: "owner", timezone: "UTC", executionDefaults: "{}", themePreference: "system", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }; next(); }], eventWriter: eventWriter(events) }));
    expect((await post(app, "/api/v1/workflows/ok/executions", {})).status).toBe(202);
    expect(events).toEqual([expect.objectContaining({ workspaceId, actorUserId: 42, action: "execution.queued", resourceType: "execution", metadata: { workflowId: "ok", status: "queued" } })]);
  });
});
