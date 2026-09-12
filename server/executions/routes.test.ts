import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import express, { type Express } from "express";
import type { CanonicalWorkflowDefinition, WorkflowExecution, WorkflowExecutionStep } from "@flowforge/common";
import { describe, expect, it } from "vitest";
import type { ExecutionRepository } from "./repository";
import { createExecutionRouter } from "./routes";
import { ExecutionService } from "./service";
import type { WorkflowRepository } from "../workflows/repository";
import { WorkflowService } from "../workflows/service";
import { identityApiErrorHandler } from "../identity/errorHandler";
import type { OperationsEventInput } from "../operations/types";

const workspaceId = "workspace-test";

const workflow: CanonicalWorkflowDefinition = {
  id: "workflow-route", name: "Route fixture", schemaVersion: "1.0", createdAt: "2026-08-25T00:00:00.000Z", updatedAt: "2026-08-25T00:00:00.000Z",
  nodes: [{ id: "start", type: "trigger.manual", category: "trigger", position: { x: 0, y: 0 }, configuration: {} }, { id: "map", type: "transform.data", category: "data", position: { x: 240, y: 0 }, configuration: { mapping: "email" } }],
  edges: [{ id: "start-map", source: "start", target: "map" }],
};

function memoryWorkflows(value: CanonicalWorkflowDefinition): WorkflowRepository {
  return { list: async space => space === workspaceId ? [value] : [], findById: async (space, id) => space === workspaceId && id === value.id ? value : undefined, create: async (_space, input) => input, replace: async (_space, input) => input, remove: async () => false };
}
function memoryExecutions(): ExecutionRepository {
  const executions = new Map<string, WorkflowExecution>(); const steps = new Map<string, WorkflowExecutionStep>();
  return { createExecution: async value => (executions.set(value.id, value), value), updateExecution: async value => (executions.set(value.id, value), value), findExecution: async id => executions.get(id), listExecutions: async workflowId => Array.from(executions.values()).filter(value => value.workflowId === workflowId), createStep: async value => (steps.set(value.id, value), value), updateStep: async value => (steps.set(value.id, value), value), listSteps: async executionId => Array.from(steps.values()).filter(value => value.executionId === executionId).sort((a, b) => a.sequence - b.sequence) };
}
function appWith(value: CanonicalWorkflowDefinition, events?: OperationsEventInput[]) {
  const app = express(); app.use(express.json()); app.use("/api/v1", createExecutionRouter(new ExecutionService(new WorkflowService(memoryWorkflows(value)), memoryExecutions()), { guards: [(request, _response, next) => { const role = request.get("x-test-role") as "owner" | "admin" | "editor" | "viewer" | undefined; request.identity = { user: { id: 1 } } as never; request.activeWorkspace = { id: workspaceId, name: "Test workshop", slug: "test", ownerId: 1, role: role ?? "owner", timezone: "UTC", executionDefaults: "{}", themePreference: "system", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }; next(); }], ...(events ? { eventWriter: { async emit(event) { events.push(event); } } } : {}) })); app.use(identityApiErrorHandler); return app;
}
async function request(app: Express, method: string, path: string, body?: unknown, role = "owner") {
  const server = createServer(app); await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve)); const { port } = server.address() as AddressInfo;
  try { const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), "x-test-role": role }, body: body ? JSON.stringify(body) : undefined }); return { status: response.status, body: response.status === 204 ? undefined : await response.json() }; }
  finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

describe("Phase 3 execution API", () => {
  it("validates, plans, dry-runs, retrieves steps, and lists execution history", async () => {
    const app = appWith(workflow);
    expect((await request(app, "POST", "/api/v1/workflows/workflow-route/validate")).body.validation).toMatchObject({ valid: true });
    expect((await request(app, "POST", "/api/v1/workflows/workflow-route/plan")).body.plan.orderedSteps.map((step: { nodeId: string }) => step.nodeId)).toEqual(["start", "map"]);
    const started = await request(app, "POST", "/api/v1/workflows/workflow-route/executions", { input: { sample: true } });
    expect(started.status).toBe(202); expect(started.body.execution.status).toBe("queued");
    const executionId = started.body.execution.id as string;
    expect((await request(app, "GET", `/api/v1/executions/${executionId}`)).body.execution.id).toBe(executionId);
    expect((await request(app, "GET", "/api/v1/workflows/workflow-route/executions")).body.executions).toEqual(expect.arrayContaining([expect.objectContaining({ id: executionId, status: "queued" })]));
  });

  it("returns structured validation errors when a dry run is not executable", async () => {
    const cyclic = { ...workflow, edges: [{ id: "start-map", source: "start", target: "map" }, { id: "map-start", source: "map", target: "start" }] };
    const response = await request(appWith(cyclic), "POST", "/api/v1/workflows/workflow-route/executions");
    expect(response).toMatchObject({ status: 400, body: { error: { code: "WORKFLOW_EXECUTION_VALIDATION_ERROR" } } });
    expect(response.body.error.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: "WORKFLOW_CYCLE" })]));
  });

  it("keeps viewers read-only while editors, administrators, and owners can execute", async () => {
    const app = appWith(workflow);
    expect((await request(app, "GET", "/api/v1/workflows/workflow-route/executions", undefined, "viewer")).status).toBe(200);
    expect(await request(app, "POST", "/api/v1/workflows/workflow-route/executions", {}, "viewer")).toMatchObject({ status: 403, body: { error: { code: "WORKSPACE_PERMISSION_DENIED" } } });
    expect((await request(app, "POST", "/api/v1/workflows/workflow-route/executions", {}, "editor")).status).toBe(202);
    expect((await request(app, "POST", "/api/v1/workflows/workflow-route/executions", {}, "admin")).status).toBe(202);
    expect((await request(app, "POST", "/api/v1/workflows/workflow-route/executions", {}, "owner")).status).toBe(202);
  }, 15000);

  it("keeps Phase 5B intelligence dry runs tenant-guarded and viewer-denied while preserving editor execution", async () => {
    const intelligent = { ...workflow, nodes: [
      { id: "decision", type: "logic.decision", category: "logic" as const, position: { x: 0, y: 0 }, configuration: { leftExpression: "customer.tier", operator: "equals", rightExpression: "gold", trueBranch: "approved", defaultBranch: "default", branches: "[]" } },
      { id: "http", type: "integration.http", category: "integration" as const, position: { x: 180, y: 0 }, configuration: { method: "GET", url: "https://example.test/approved", headers: "{}", query: "{}", timeoutMs: 25, mockStatus: 200 } },
    ], edges: [{ id: "decision-http", source: "decision", target: "http", metadata: { branch: "approved" } }] };
    const app = appWith(intelligent);
    expect((await request(app, "POST", "/api/v1/workflows/workflow-route/executions", { input: { customer: { tier: "gold" } } }, "viewer")).status).toBe(403);
    const editor = await request(app, "POST", "/api/v1/workflows/workflow-route/executions", { input: { customer: { tier: "gold" } } }, "editor");
    expect(editor).toMatchObject({ status: 202, body: { execution: { status: "queued" } } });
  });

  it("streams deterministic runtime events and a final execution result through the protected endpoint", async () => {
    const streamed = { ...workflow, nodes: [{ id: "llm", type: "ai.llm", category: "ai" as const, position: { x: 0, y: 0 }, configuration: { provider: "mock", model: "mock-deterministic-v1", temperature: 0, maxTokens: 64, timeoutMs: 5000, systemPrompt: "Be precise", userPrompt: "Customer {{customer.name}}" } }], edges: [] };
    const app = appWith(streamed); const server = createServer(app); await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve)); const { port } = server.address() as AddressInfo;
    try { const response = await fetch(`http://127.0.0.1:${port}/api/v1/workflows/workflow-route/executions/stream`, { method: "POST", headers: { "content-type": "application/json", "x-test-role": "editor" }, body: JSON.stringify({ input: { customer: { name: "Ada" } } }) }); const body = await response.text(); expect(response.headers.get("content-type")).toContain("text/event-stream"); expect(body).toContain("event: runtime"); expect(body).toContain("StreamingStarted"); expect(body).toContain("ChunkReceived"); expect(body).toContain("ExecutionCompleted"); expect(body).toContain("event: completed"); }
    finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
    expect((await request(appWith(streamed), "POST", "/api/v1/workflows/workflow-route/executions/stream", {}, "viewer")).status).toBe(403);
  });

  it("keeps live execution routes permission-guarded, mock-compatible, and audit-safe before any real provider activation", async () => {
    const events: OperationsEventInput[] = []; const app = appWith(workflow, events);
    expect((await request(app, "POST", "/api/v1/workflows/workflow-route/executions/live", {}, "viewer")).status).toBe(403);
    const result = await request(app, "POST", "/api/v1/workflows/workflow-route/executions/live", {}, "editor");
    expect(result).toMatchObject({ status: 201, body: { execution: { status: "succeeded", output: { dryRun: false } } } });
    expect(events[0]).toMatchObject({ action: "ai_provider_execution.completed", metadata: { executionMode: "live" } }); expect(events[0]?.metadata).not.toHaveProperty("credentialReferenceId");
    const server = createServer(app); await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve)); const { port } = server.address() as AddressInfo;
    try { const response = await fetch(`http://127.0.0.1:${port}/api/v1/workflows/workflow-route/executions/live/stream`, { method: "POST", headers: { "content-type": "application/json", "x-test-role": "owner" }, body: JSON.stringify({ input: {} }) }); const body = await response.text(); expect(response.headers.get("content-type")).toContain("text/event-stream"); expect(body).toContain("ExecutionStarted"); expect(body).toContain("ExecutionCompleted"); expect(body).toContain("event: completed"); }
    finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
  });
});
