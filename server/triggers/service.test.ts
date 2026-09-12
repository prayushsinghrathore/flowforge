import { describe, expect, it } from "vitest";
import type { CanonicalWorkflowDefinition } from "@flowforge/common";
import { InMemoryExecutionRuntimeRepository } from "../executions/runtimeRepository";
import type { ExecutionService } from "../executions/service";
import { InMemoryWorkflowTriggerRepository } from "./repository";
import { TriggerService } from "./service";
import type { WorkflowTriggerRepository } from "./types";

const workflow: CanonicalWorkflowDefinition = { id: "workflow-trigger", name: "Trigger workflow", schemaVersion: "1", nodes: [{ id: "start", type: "logic.start", category: "logic", position: { x: 0, y: 0 }, configuration: {} }], edges: [], createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
const workflowService = { async get(_workspaceId: string, id: string) { if (id !== workflow.id) throw new Error("missing"); return workflow; } } as never;
const executionService = { async plan() { return { workflowId: workflow.id, workflowVersion: workflow.schemaVersion, orderedSteps: [], validation: { valid: true, errors: [] } }; }, async workflowSnapshot() { return workflow; } } as unknown as ExecutionService;

describe("workflow triggers", () => {
  it("creates a secret-bearing webhook and queues only with the correct secret", async () => {
    const repository = new InMemoryWorkflowTriggerRepository();
    const runtime = new InMemoryExecutionRuntimeRepository();
    const service = new TriggerService(repository, workflowService, executionService, runtime);
    const created = await service.create("workspace-trigger", workflow.id, 7, { type: "webhook", name: "Inbound events" });
    expect(created.secret).toEqual(expect.any(String));
    expect(created.trigger).not.toHaveProperty("secretHash");
    expect(await service.fireWebhook(created.trigger.id, "wrong-secret", { ignored: true })).toBeUndefined();
    const execution = await service.fireWebhook(created.trigger.id, created.secret, { event: "created" });
    expect(execution).toMatchObject({ status: "queued", triggerType: "webhook", input: { event: "created" } });
    expect((await runtime.events("workspace-trigger", execution!.id))[0]).toMatchObject({ type: "ExecutionQueued", data: { triggerId: created.trigger.id, triggerType: "webhook" } });
  });

  it("advances due schedule triggers after enqueueing their workflow", async () => {
    const repository: WorkflowTriggerRepository = new InMemoryWorkflowTriggerRepository();
    const runtime = new InMemoryExecutionRuntimeRepository();
    const service = new TriggerService(repository, workflowService, executionService, runtime);
    const created = await service.create("workspace-trigger", workflow.id, 7, { type: "schedule", schedule: "every:1s" });
    const fired = await service.runDue(new Date(Date.now() + 2_000));
    expect(fired).toBe(1);
    expect((await repository.find(created.trigger.id))?.nextRunAt).toBeTruthy();
  });
});
