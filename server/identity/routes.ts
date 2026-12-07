import type { Express, NextFunction, Request, Response } from "express";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { attachIdentity, csrfCookieOptions, requireIdentity, requireSameOrigin, sessionCookieOptions } from "./middleware";
import { IDENTITY_CSRF_COOKIE, IDENTITY_SESSION_COOKIE, IdentityService } from "./service";
import { toSafeUser } from "./types";
import { randomBytes } from "node:crypto";
import { registerOidcRoutes } from "./oidc";
import { passwordRecoveryAvailable } from "./email";

function wrap(handler: (request: Request, response: Response) => Promise<void>) { return (request: Request, response: Response, next: NextFunction) => void handler(request, response).catch(next); }
function setIdentityCookies(request: Request, response: Response, token: string) { response.cookie(IDENTITY_SESSION_COOKIE, token, sessionCookieOptions(request)); response.cookie(IDENTITY_CSRF_COOKIE, randomBytes(24).toString("hex"), csrfCookieOptions(request)); }
function clearIdentityCookies(request: Request, response: Response) { const { maxAge: _sessionAge, ...sessionOptions } = sessionCookieOptions(request); const { maxAge: _csrfAge, ...csrfOptions } = csrfCookieOptions(request); response.clearCookie(IDENTITY_SESSION_COOKIE, sessionOptions); response.clearCookie(IDENTITY_CSRF_COOKIE, csrfOptions); }

export function createIdentityRouter(service = new IdentityService()) {
  const router = Router(); router.use((_request, response, next) => { response.setHeader("connection", "close"); next(); }); const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: "draft-8", legacyHeaders: false, skip: () => process.env.NODE_ENV === "test", handler: (_request, response) => response.status(429).json({ error: { code: "AUTH_RATE_LIMITED", message: "Too many authentication attempts. Try again later." } }) });
  router.get("/auth/config", (_request, response) => response.json({ oidcEnabled: Boolean(process.env.OIDC_ISSUER_URL && process.env.OIDC_CLIENT_ID && process.env.OIDC_REDIRECT_URI), mfaAvailable: Boolean(process.env.JWT_SECRET || process.env.MFA_ENCRYPTION_KEY), passwordRecoveryAvailable: passwordRecoveryAvailable() }));
  router.post("/auth/password-reset/request", authLimiter, requireSameOrigin, wrap(async (request, response) => { const origin = request.get("origin") ?? `${request.protocol}://${request.get("host") ?? "localhost"}`; response.json(await service.requestPasswordReset(request.body, origin)); }));
  router.post("/auth/password-reset/confirm", authLimiter, requireSameOrigin, wrap(async (request, response) => { response.json(await service.resetPassword(request.body)); }));
  router.post("/auth/register", authLimiter, requireSameOrigin, wrap(async (request, response) => { const result = await service.register(request.body); setIdentityCookies(request, response, result.session.token); response.status(201).json({ user: toSafeUser(result.user), workspace: result.workspace, workspaces: [result.workspace] }); }));
  router.post("/auth/login", authLimiter, requireSameOrigin, wrap(async (request, response) => { const result = await service.login(request.body); setIdentityCookies(request, response, result.session.token); response.json({ user: toSafeUser(result.user), workspaces: result.workspaces }); }));
  router.post("/auth/logout", attachIdentity(service), requireSameOrigin, wrap(async (request, response) => { await service.logout(request.identity?.sessionId); clearIdentityCookies(request, response); response.status(204).send(); }));
  router.get("/auth/me", attachIdentity(service), requireIdentity, wrap(async (request, response) => { const identity = await service.requireIdentity(request.identity); response.json({ user: toSafeUser(identity.user), workspaces: await service.listWorkspaces(identity.user.id) }); }));
  router.get("/auth/mfa/status", attachIdentity(service), requireIdentity, wrap(async (request, response) => { const identity = await service.requireIdentity(request.identity); response.json({ enabled: await (await import("./mfa")).mfaService.required(identity.user.id) }); }));
  router.post("/auth/mfa/enroll", attachIdentity(service), requireIdentity, requireSameOrigin, wrap(async (request, response) => { const identity = await service.requireIdentity(request.identity); response.status(201).json(await service.beginMfa(identity.user.id, identity.user.email ?? "account")); }));
  router.post("/auth/mfa/confirm", attachIdentity(service), requireIdentity, requireSameOrigin, wrap(async (request, response) => { const identity = await service.requireIdentity(request.identity); await service.confirmMfa(identity.user.id, request.body?.code); response.status(204).send(); }));
  router.post("/auth/mfa/disable", attachIdentity(service), requireIdentity, requireSameOrigin, wrap(async (request, response) => { const identity = await service.requireIdentity(request.identity); await service.disableMfa(identity.user.id, request.body?.code); response.status(204).send(); }));
  return router;
}

export function registerIdentityRoutes(app: Express, service?: IdentityService) {
  const identity = service ?? new IdentityService();
  app.use("/api/v1", createIdentityRouter(identity));
  registerOidcRoutes(app, identity);
}
