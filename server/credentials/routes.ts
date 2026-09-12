import { Router } from "express";
import type { Express, Request, RequestHandler, Response } from "express";
import { WorkspaceForbiddenError } from "../identity/errors";
import { attachIdentity, requireActiveWorkspace, requireIdentity, requireSameOrigin, requireWorkspacePermission } from "../identity/middleware";
import { CredentialReferenceNotFoundError, CredentialReferenceStorageUnavailableError, CredentialReferenceValidationError } from "./errors";
import { CredentialReferenceService } from "./service";
import type { OperationsEventWriter } from "../operations/types";

function wrap(handler: (request: Request, response: Response) => Promise<void>) { return (request: Request, response: Response, next: (error?: unknown) => void) => void handler(request, response).catch(next); }
function requireWorkspacePath(request: Request) { if (request.params.id !== request.activeWorkspace!.id) throw new WorkspaceForbiddenError(); }

export function createCredentialReferenceRouter(service = new CredentialReferenceService(), options: { guards?: RequestHandler[]; eventWriter?: OperationsEventWriter } = {}) {
  const router = Router(); router.use((_request, response, next) => { response.setHeader("connection", "close"); next(); });
  router.use(...(options.guards ?? [attachIdentity(), requireIdentity, requireActiveWorkspace()]));
  router.get("/workspaces/:id/references", wrap(async (request, response) => { requireWorkspacePath(request); response.json({ references: await service.list(request.activeWorkspace!.id) }); }));
  router.post("/workspaces/:id/references", requireSameOrigin, requireWorkspacePermission("workspace:manage"), wrap(async (request, response) => { requireWorkspacePath(request); const reference = await service.create(request.activeWorkspace!.id, request.identity!.user.id, request.body); await options.eventWriter?.emit({ workspaceId: request.activeWorkspace!.id, actorUserId: request.identity!.user.id, action: "credential_reference.created", resourceType: "credential_reference", resourceId: reference.id, metadata: { authorizationScheme: reference.authorizationScheme, status: reference.status } }); response.status(201).json({ reference }); }));
  router.delete("/workspaces/:id/references/:referenceId", requireSameOrigin, requireWorkspacePermission("workspace:manage"), wrap(async (request, response) => { requireWorkspacePath(request); await service.revoke(request.activeWorkspace!.id, request.params.referenceId); await options.eventWriter?.emit({ workspaceId: request.activeWorkspace!.id, actorUserId: request.identity!.user.id, action: "credential_reference.revoked", resourceType: "credential_reference", resourceId: request.params.referenceId, metadata: { status: "revoked" } }); response.status(204).send(); }));
  return router;
}

export function registerCredentialReferenceRoutes(app: Express, service?: CredentialReferenceService, options?: { eventWriter?: OperationsEventWriter }) { app.use("/api/v1/credentials", createCredentialReferenceRouter(service, options)); }

export function credentialReferenceApiErrorHandler(error: unknown, _request: Request, response: Response, next: (error?: unknown) => void) {
  if (response.headersSent) return next(error);
  if (error instanceof CredentialReferenceValidationError) return response.status(400).json({ error: { code: "CREDENTIAL_REFERENCE_VALIDATION_ERROR", message: error.message, issues: error.issues } });
  if (error instanceof CredentialReferenceNotFoundError) return response.status(404).json({ error: { code: "CREDENTIAL_REFERENCE_NOT_FOUND", message: error.message } });
  if (error instanceof CredentialReferenceStorageUnavailableError) return response.status(503).json({ error: { code: "CREDENTIAL_REFERENCE_STORAGE_UNAVAILABLE", message: error.message } });
  return next(error);
}
