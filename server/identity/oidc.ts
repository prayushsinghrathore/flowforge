import type { Express, Request, Response } from "express";
import { randomBytes } from "node:crypto";
import { parse } from "cookie";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { IDENTITY_CSRF_COOKIE, IDENTITY_SESSION_COOKIE } from "./service";
import { csrfCookieOptions, sessionCookieOptions } from "./middleware";
import type { IdentityService } from "./service";

const STATE_COOKIE = "flowforge_oidc_state";
const NONCE_COOKIE = "flowforge_oidc_nonce";
const issuer = () => process.env.OIDC_ISSUER_URL?.replace(/\/$/, "");
const configured = () => Boolean(issuer() && process.env.OIDC_CLIENT_ID && process.env.OIDC_CLIENT_SECRET && process.env.OIDC_REDIRECT_URI);
const callbackState = (request: Request) => parse(request.headers.cookie ?? "")[STATE_COOKIE];

async function discovery() { const base = issuer(); if (!base || !configured()) throw new Error("OIDC is not configured"); const response = await fetch(`${base}/.well-known/openid-configuration`); if (!response.ok) throw new Error("OIDC discovery failed"); return await response.json() as { authorization_endpoint: string; token_endpoint: string; userinfo_endpoint?: string; jwks_uri?: string }; }
function setSession(response: Response, request: Request, token: string) { response.cookie(IDENTITY_SESSION_COOKIE, token, sessionCookieOptions(request)); response.cookie(IDENTITY_CSRF_COOKIE, randomBytes(24).toString("hex"), csrfCookieOptions(request)); response.clearCookie(STATE_COOKIE, { path: "/" }); response.clearCookie(NONCE_COOKIE, { path: "/" }); }

export function registerOidcRoutes(app: Express, service: IdentityService) {
  app.get("/api/v1/auth/oidc/start", async (_request, response) => {
    if (!configured()) return response.status(404).json({ error: { code: "OIDC_NOT_CONFIGURED", message: "Single sign-on is not configured" } });
    const metadata = await discovery(); const state = randomBytes(24).toString("base64url"); const nonce = randomBytes(24).toString("base64url"); const url = new URL(metadata.authorization_endpoint); url.searchParams.set("client_id", process.env.OIDC_CLIENT_ID!); url.searchParams.set("redirect_uri", process.env.OIDC_REDIRECT_URI!); url.searchParams.set("response_type", "code"); url.searchParams.set("scope", process.env.OIDC_SCOPES || "openid profile email"); url.searchParams.set("state", state); url.searchParams.set("nonce", nonce); const cookie = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 10 * 60 * 1000 }; response.cookie(STATE_COOKIE, state, cookie); response.cookie(NONCE_COOKIE, nonce, cookie); return response.redirect(url.toString());
  });
  app.get("/api/v1/auth/oidc/callback", async (request, response) => {
    try {
      const cookies = parse(request.headers.cookie ?? ""); if (!configured() || !request.query.code || !request.query.state || request.query.state !== callbackState(request) || !cookies[NONCE_COOKIE]) return response.status(400).send("The single sign-on callback is invalid.");
      const metadata = await discovery(); const tokenResponse = await fetch(metadata.token_endpoint, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code: String(request.query.code), redirect_uri: process.env.OIDC_REDIRECT_URI!, client_id: process.env.OIDC_CLIENT_ID!, client_secret: process.env.OIDC_CLIENT_SECRET! }) });
      if (!tokenResponse.ok) return response.status(401).send("The identity provider rejected the sign-in."); const tokens = await tokenResponse.json() as { access_token?: string; id_token?: string }; if (!tokens.access_token || !tokens.id_token || !metadata.userinfo_endpoint || !metadata.jwks_uri) return response.status(401).send("The identity provider did not return a usable identity."); const verified = await jwtVerify(tokens.id_token, createRemoteJWKSet(new URL(metadata.jwks_uri)), { issuer: issuer()!, audience: process.env.OIDC_CLIENT_ID! }); if (!verified.payload.sub || verified.payload.nonce !== cookies[NONCE_COOKIE]) return response.status(401).send("The identity provider subject is invalid.");
      const profileResponse = await fetch(metadata.userinfo_endpoint, { headers: { authorization: `Bearer ${tokens.access_token}` } }); if (!profileResponse.ok) return response.status(401).send("The identity provider profile could not be loaded."); const profile = await profileResponse.json() as { sub?: string; email?: string; name?: string; preferred_username?: string }; const subject = profile.sub || verified.payload.sub; if (!subject || !profile.email) return response.status(422).send("The identity provider did not return a subject and email.");
      const result = await service.loginFederated({ openId: `oidc:${subject}`, email: profile.email.trim().toLowerCase(), name: profile.name || profile.preferred_username || profile.email }); setSession(response, request, result.session.token); return response.redirect("/");
    } catch (error) { return response.status(500).send(error instanceof Error ? "Single sign-on could not be completed." : "Single sign-on failed."); }
  });
}
