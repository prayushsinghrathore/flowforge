import { randomUUID } from "node:crypto";
import type { CanonicalWorkflowDefinition } from "@flowforge/common";
import { type WorkflowRepository, workflowRepository } from "./repository";
import { parseWorkflowDraft, toCanonicalWorkflow } from "./validation";

export class WorkflowNotFoundError extends Error {
  constructor(id: string) {
    super(`Workflow '${id}' was not found`);
    this.name = "WorkflowNotFoundError";
  }
}

export class WorkflowService {
  constructor(private readonly repository: WorkflowRepository = workflowRepository) {}

  list(workspaceId: string) {
    return this.repository.list(workspaceId);
  }

  async get(workspaceId: string, id: string) {
    const workflow = await this.repository.findById(workspaceId, id);
    if (!workflow) throw new WorkflowNotFoundError(id);
    return workflow;
  }

  async create(workspaceId: string, input: unknown) {
    const draft = parseWorkflowDraft(input);
    const now = new Date().toISOString();
    const workflow = toCanonicalWorkflow(randomUUID(), draft, now);
    return this.repository.create(workspaceId, workflow);
  }

  async replace(workspaceId: string, id: string, input: unknown) {
    await this.get(workspaceId, id);
    const draft = parseWorkflowDraft(input);
    const current = await this.get(workspaceId, id);
    const workflow = toCanonicalWorkflow(id, draft, current.createdAt, new Date().toISOString());
    const replaced = await this.repository.replace(workspaceId, workflow);
    if (!replaced) throw new WorkflowNotFoundError(id);
    return replaced;
  }

  async remove(workspaceId: string, id: string) {
    const removed = await this.repository.remove(workspaceId, id);
    if (!removed) throw new WorkflowNotFoundError(id);
  }
}
