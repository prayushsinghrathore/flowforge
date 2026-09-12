import type { Express, Request, RequestHandler, Response } from "express";
import { Router } from "express";
import { WorkflowStorageUnavailableError, StoredWorkflowDefinitionError } from "./repository";
import { WorkflowNotFoundError, WorkflowService } from "./service";
import { WorkflowValidationError } from "./validation";
import { attachIdentity, requireActiveWorkspace, requireIdentity, requireSameOrigin, requireWorkspacePermission } from "../identity/middleware";
import type { OperationsEventWriter } from "../operations/types";

const noOperationEvents: OperationsEventWriter = { async emit() {} };

function sendError(error: unknown, response: Response) {
  if (error instanceof WorkflowValidationError) {
    return response.status(400).json({ error: { code: "WORKFLOW_VALIDATION_ERROR", message: error.message, issues: error.issues } });
  }
  if (error instanceof WorkflowNotFoundError) {
    return response.status(404).json({ error: { code: "WORKFLOW_NOT_FOUND", message: error.message } });
  }
  if (error instanceof WorkflowStorageUnavailableError) {
    return response.status(503).json({ error: { code: "WORKFLOW_STORAGE_UNAVAILABLE", message: error.message } });
  }
  if (error instanceof StoredWorkflowDefinitionError) {
    return response.status(500).json({ error: { code: "WORKFLOW_DEFINITION_CORRUPT", message: error.message } });
  }
  return response.status(500).json({ error: { code: "WORKFLOW_INTERNAL_ERROR", message: "An unexpected workflow error occurred" } });
}

export function createWorkflowRouter(service = new WorkflowService(), options: { guards?: RequestHandler[], eventWriter?: OperationsEventWriter } = {}) {
  const router = Router();
  const eventWriter = options.eventWriter ?? noOperationEvents;
  router.use(...(options.guards ?? [attachIdentity(), requireIdentity, requireActiveWorkspace()]));

  router.get("/", requireWorkspacePermission("workflow:read"), async (request, response) => {
    try { response.json({ workflows: await service.list(request.activeWorkspace!.id) }); } catch (error) { sendError(error, response); }
  });
  router.post("/", requireSameOrigin, requireWorkspacePermission("workflow:write"), async (request, response) => {
    try { const workflow = await service.create(request.activeWorkspace!.id, request.body); const actorUserId = request.identity?.user.id; await eventWriter.emit({ workspaceId: request.activeWorkspace!.id, ...(actorUserId ? { actorUserId } : {}), action: "workflow.created", resourceType: "workflow", resourceId: workflow.id, metadata: { name: workflow.name } }); response.status(201).json({ workflow }); } catch (error) { sendError(error, response); }
  });
  router.get("/:id", requireWorkspacePermission("workflow:read"), async (request, response) => {
    try { response.json({ workflow: await service.get(request.activeWorkspace!.id, request.params.id) }); } catch (error) { sendError(error, response); }
  });
  router.put("/:id", requireSameOrigin, requireWorkspacePermission("workflow:write"), async (request, response) => {
    try { const workflow = await service.replace(request.activeWorkspace!.id, request.params.id, request.body); const actorUserId = request.identity?.user.id; await eventWriter.emit({ workspaceId: request.activeWorkspace!.id, ...(actorUserId ? { actorUserId } : {}), action: "workflow.updated", resourceType: "workflow", resourceId: workflow.id, metadata: { name: workflow.name } }); response.json({ workflow }); } catch (error) { sendError(error, response); }
  });
  router.delete("/:id", requireSameOrigin, requireWorkspacePermission("workflow:write"), async (request, response) => {
    try { await service.remove(request.activeWorkspace!.id, request.params.id); const actorUserId = request.identity?.user.id; await eventWriter.emit({ workspaceId: request.activeWorkspace!.id, ...(actorUserId ? { actorUserId } : {}), action: "workflow.deleted", resourceType: "workflow", resourceId: request.params.id }); response.status(204).send(); } catch (error) { sendError(error, response); }
  });

  return router;
}

export function registerWorkflowRoutes(app: Express, service?: WorkflowService, eventWriter?: OperationsEventWriter) {
  app.use("/api/v1/workflows", createWorkflowRouter(service, { ...(eventWriter ? { eventWriter } : {}) }));
}
