import type { Express, NextFunction, Request, RequestHandler, Response } from "express";
import { Router } from "express";
import { WorkspaceForbiddenError, WorkspacePermissionError } from "../identity/errors";
import { attachIdentity, requireActiveWorkspace, requireActiveWorkspaceFromStreamQuery, requireIdentity, requireSameOrigin } from "../identity/middleware";
import { OperationsNotFoundError, OperationsStorageUnavailableError, OperationsValidationError } from "./errors";
import { notificationStream } from "./notificationStream";
import { OperationsService } from "./service";

function wrap(handler: (request: Request, response: Response) => Promise<void>) { return (request: Request, response: Response, next: NextFunction) => void handler(request, response).catch(next); }
function input(request: Request) { return request.query as Record<string, unknown>; }
function requireWorkspacePath(request: Request) { if (request.params.id !== request.activeWorkspace!.id) throw new WorkspaceForbiddenError(); }
function requireAuditRole(request: Request) { if (request.activeWorkspace!.role !== "owner" && request.activeWorkspace!.role !== "admin") throw new WorkspacePermissionError(); }

export function createOperationsRouter(service = new OperationsService(), options: { guards?: RequestHandler[]; streamGuards?: RequestHandler[] } = {}) {
  const router = Router();
  router.get("/notifications/stream", ...(options.streamGuards ?? [attachIdentity(), requireIdentity, requireActiveWorkspaceFromStreamQuery()]), (request, response, next) => { try { response.status(200).set({ "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" }); response.flushHeaders(); const unsubscribe = notificationStream.subscribe(request.activeWorkspace!.id, request.identity!.user.id, response); const heartbeat = setInterval(() => response.write(": keepalive\n\n"), 25000); request.on("close", () => { clearInterval(heartbeat); unsubscribe(); }); } catch (error) { next(error); } });
  router.use((_request, response, next) => { response.setHeader("connection", "close"); next(); });
  router.use(...(options.guards ?? [attachIdentity(), requireIdentity, requireActiveWorkspace()]));

  router.get("/workspaces/:id/audit", wrap(async (request, response) => { requireWorkspacePath(request); requireAuditRole(request); response.json(await service.listAudit(request.activeWorkspace!.id, input(request))); }));
  router.get("/workspaces/:id/activity", wrap(async (request, response) => { requireWorkspacePath(request); response.json(await service.listActivity(request.activeWorkspace!.id, input(request))); }));
  router.get("/workspaces/:id/audit/history", wrap(async (request, response) => { requireWorkspacePath(request); requireAuditRole(request); response.json(await service.history(request.activeWorkspace!.id, input(request))); }));
  router.get("/workspaces/:id/activity/history", wrap(async (request, response) => { requireWorkspacePath(request); response.json(await service.history(request.activeWorkspace!.id, input(request))); }));
  router.get("/workspaces/:id/audit/export", wrap(async (request, response) => { requireWorkspacePath(request); requireAuditRole(request); response.setHeader("content-type", "text/csv; charset=utf-8"); response.setHeader("content-disposition", "attachment; filename=flowforge-audit-history.csv"); response.send(await service.exportHistory(request.activeWorkspace!.id, input(request))); }));
  router.get("/workspaces/:id/activity/export", wrap(async (request, response) => { requireWorkspacePath(request); response.setHeader("content-type", "text/csv; charset=utf-8"); response.setHeader("content-disposition", "attachment; filename=flowforge-activity-history.csv"); response.send(await service.exportHistory(request.activeWorkspace!.id, input(request))); }));
  router.get("/workspaces/:id/search", wrap(async (request, response) => { requireWorkspacePath(request); response.json(await service.search(request.activeWorkspace!.id, input(request))); }));
  router.get("/workspaces/:id/dashboard", wrap(async (request, response) => { requireWorkspacePath(request); response.json({ dashboard: await service.dashboard(request.activeWorkspace!.id) }); }));
  router.get("/workspaces/:id/onboarding", wrap(async (request, response) => { requireWorkspacePath(request); response.json({ onboarding: await service.onboarding(request.activeWorkspace!.id, request.identity!.user.id) }); }));
  router.post("/workspaces/:id/onboarding/dismiss", requireSameOrigin, wrap(async (request, response) => { requireWorkspacePath(request); await service.dismissOnboarding(request.activeWorkspace!.id, request.identity!.user.id); response.status(204).send(); }));

  router.get("/notifications", wrap(async (request, response) => { response.json(await service.listNotifications(request.activeWorkspace!.id, request.identity!.user.id, input(request))); }));
  router.get("/notifications/preferences", wrap(async (request, response) => { response.json({ preferences: await service.notificationPreferences(request.activeWorkspace!.id, request.identity!.user.id) }); }));
  router.patch("/notifications/preferences", requireSameOrigin, wrap(async (request, response) => { response.json({ preferences: await service.updateNotificationPreferences(request.activeWorkspace!.id, request.identity!.user.id, request.body) }); }));
  router.post("/notifications/read-all", requireSameOrigin, wrap(async (request, response) => { response.json(await service.markAllNotificationsRead(request.activeWorkspace!.id, request.identity!.user.id)); }));
  router.post("/notifications/:id/read", requireSameOrigin, wrap(async (request, response) => { await service.markNotificationRead(request.activeWorkspace!.id, request.identity!.user.id, request.params.id); response.status(204).send(); }));
  router.delete("/notifications/:id", requireSameOrigin, wrap(async (request, response) => { await service.dismissNotification(request.activeWorkspace!.id, request.identity!.user.id, request.params.id); response.status(204).send(); }));
  return router;
}

export function registerOperationsRoutes(app: Express, service?: OperationsService) { app.use("/api/v1/operations", createOperationsRouter(service)); }

export function operationsApiErrorHandler(error: unknown, _request: Request, response: Response, next: NextFunction) {
  if (response.headersSent) return next(error);
  if (error instanceof OperationsValidationError) return response.status(400).json({ error: { code: "OPERATIONS_VALIDATION_ERROR", message: error.message, issues: error.issues } });
  if (error instanceof OperationsNotFoundError) return response.status(404).json({ error: { code: "OPERATIONS_NOT_FOUND", message: error.message } });
  if (error instanceof OperationsStorageUnavailableError) return response.status(503).json({ error: { code: "OPERATIONS_STORAGE_UNAVAILABLE", message: error.message } });
  return next(error);
}
