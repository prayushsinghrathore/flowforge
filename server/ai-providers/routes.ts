import { Router, type Express, type Request, type RequestHandler, type Response } from "express";
import { WorkspaceForbiddenError } from "../identity/errors";
import { attachIdentity, requireActiveWorkspace, requireIdentity, requireSameOrigin, requireWorkspacePermission } from "../identity/middleware";
import type { OperationsEventWriter } from "../operations/types";
import { AiProviderSettingsStorageUnavailableError, AiProviderSettingsValidationError, AiProviderUsageStorageUnavailableError } from "./errors";
import { AiProviderSettingsService, AiProviderUsageService } from "./service";

function wrap(handler: (request: Request, response: Response) => Promise<void>) { return (request: Request, response: Response, next: (error?: unknown) => void) => void handler(request, response).catch(next); }
function requireWorkspacePath(request: Request) { if (request.params.id !== request.activeWorkspace!.id) throw new WorkspaceForbiddenError(); }
function days(value: unknown) { const parsed = typeof value === "string" ? Number(value) : 30; return Number.isInteger(parsed) && parsed >= 1 && parsed <= 90 ? parsed : 30; }

export function createAiProviderRouter(settings = new AiProviderSettingsService(), usage = new AiProviderUsageService(), options: { guards?: RequestHandler[]; eventWriter?: OperationsEventWriter } = {}) {
  const router = Router(); router.use((_request, response, next) => { response.setHeader("connection", "close"); next(); }); router.use(...(options.guards ?? [attachIdentity(), requireIdentity, requireActiveWorkspace()]));
  router.get("/registry", wrap(async (_request, response) => { response.json({ providers: settings.registryMetadata() }); }));
  router.get("/workspaces/:id/settings", wrap(async (request, response) => { requireWorkspacePath(request); response.json({ settings: await settings.get(request.activeWorkspace!.id) }); }));
  router.put("/workspaces/:id/settings", requireSameOrigin, requireWorkspacePermission("workspace:manage"), wrap(async (request, response) => { requireWorkspacePath(request); const saved = await settings.update(request.activeWorkspace!.id, request.body); await options.eventWriter?.emit({ workspaceId: request.activeWorkspace!.id, actorUserId: request.identity!.user.id, action: "ai_provider_settings.updated", resourceType: "ai_provider_settings", resourceId: saved.id, metadata: { defaultProvider: saved.defaultProvider, defaultModel: saved.defaultModel, fallbackProvider: saved.fallbackProvider ?? null, configuredCredentialReference: Boolean(saved.credentialReferenceId) } }); response.json({ settings: saved }); }));
  router.get("/workspaces/:id/usage", requireWorkspacePermission("execution:read"), wrap(async (request, response) => { requireWorkspacePath(request); response.json({ summary: await usage.summary(request.activeWorkspace!.id, days(request.query.days)) }); }));
  router.get("/workspaces/:id/governance", requireWorkspacePermission("execution:read"), wrap(async (request, response) => { requireWorkspacePath(request); const policy = await settings.get(request.activeWorkspace!.id); response.json({ governance: await usage.governance(request.activeWorkspace!.id, policy) }); }));
  return router;
}
export function registerAiProviderRoutes(app: Express, settings?: AiProviderSettingsService, usage?: AiProviderUsageService, options?: { eventWriter?: OperationsEventWriter }) { app.use("/api/v1/ai-providers", createAiProviderRouter(settings, usage, options)); }
export function aiProviderApiErrorHandler(error: unknown, _request: Request, response: Response, next: (error?: unknown) => void) { if (response.headersSent) return next(error); if (error instanceof AiProviderSettingsValidationError) return response.status(400).json({ error: { code: "AI_PROVIDER_SETTINGS_VALIDATION_ERROR", message: error.message, issues: error.issues } }); if (error instanceof AiProviderSettingsStorageUnavailableError || error instanceof AiProviderUsageStorageUnavailableError) return response.status(503).json({ error: { code: "AI_PROVIDER_STORAGE_UNAVAILABLE", message: error.message } }); return next(error); }
