import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import express, { type Express } from "express";
import type { User } from "../../drizzle/schema";
import { describe, expect, it } from "vitest";
import { identityApiErrorHandler } from "./errorHandler";
import { type IdentityRepository } from "./repository";
import { createIdentityRouter } from "./routes";
import { IdentityService } from "./service";

function memoryRepository(): IdentityRepository {
  let nextUserId = 1; const users = new Map<number, User>(); const emails = new Map<string, number>(); const sessions = new Map<string, { id: string; userId: number; tokenHash: string; expiresAt: Date; createdAt: Date; lastSeenAt: Date }>(); const spaces = new Map<string, { id: string; name: string; slug: string; ownerId: number; createdAt: Date; updatedAt: Date }>(); const members = new Map<string, { id: string; workspaceId: string; userId: number; role: "owner" | "member"; createdAt: Date }>();
  return {
    findUserByEmail: async email => { const id = emails.get(email); return id ? users.get(id) : undefined; }, findUserById: async id => users.get(id), createPasswordUser: async input => { const now = new Date(); const user: User = { id: nextUserId++, openId: null, email: input.email, name: input.name, passwordHash: input.passwordHash, status: "active", loginMethod: "password", role: "user", createdAt: now, updatedAt: now, lastSignedIn: now }; users.set(user.id, user); emails.set(user.email, user.id); return user; }, touchUser: async () => undefined,
    createSession: async value => { sessions.set(value.id, { ...value, createdAt: new Date(), lastSeenAt: new Date() }); }, findSessionByHash: async hash => Array.from(sessions.values()).find(session => session.tokenHash === hash), removeSession: async id => { sessions.delete(id); }, createWorkspace: async value => { const now = new Date(); spaces.set(value.id, { ...value, createdAt: now, updatedAt: now }); }, createMembership: async value => { members.set(`${value.workspaceId}:${value.userId}`, { ...value, createdAt: new Date() }); }, findMembership: async (userId, workspaceId) => members.get(`${workspaceId}:${userId}`), findWorkspace: async id => spaces.get(id), listWorkspacesForUser: async userId => Array.from(members.values()).filter(member => member.userId === userId).map(member => { const space = spaces.get(member.workspaceId)!; return { ...space, role: member.role, createdAt: space.createdAt.toISOString(), updatedAt: space.updatedAt.toISOString() }; }), updateWorkspace: async (id, name) => { const space = spaces.get(id); if (space) space.name = name; return space; },
  };
}

function appWithIdentity() { const app = express(); app.use(express.json()); app.use("/api/v1", createIdentityRouter(new IdentityService(memoryRepository()))); app.use(identityApiErrorHandler); return app; }
async function request(app: Express, method: string, path: string, body?: unknown, cookie?: string) { const server = createServer(app); await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve)); const { port } = server.address() as AddressInfo; try { const csrf = cookie?.match(/(?:^|;\s*)flowforge_csrf=([^;]+)/)?.[1]; const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}), ...(csrf ? { "x-csrf-token": csrf } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: response.status, body: response.status === 204 ? undefined : await response.json(), setCookie: response.headers.get("set-cookie") ?? "" }; } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); } }

describe("password authentication API", () => {
  it("registers safely, establishes an HttpOnly SameSite session, returns /me, and invalidates the session at logout", async () => {
    const app = appWithIdentity(); const registered = await request(app, "POST", "/api/v1/auth/register", { name: "Ada Lovelace", email: "ada@example.com", password: "CorrectHorseBatteryStaple!42" });
    expect(registered.status).toBe(201); expect(registered.body).toMatchObject({ user: { email: "ada@example.com" }, workspace: { role: "owner" } }); expect(registered.body.user).not.toHaveProperty("passwordHash"); expect(registered.setCookie).toContain("HttpOnly"); expect(registered.setCookie).toContain("SameSite=Lax"); const cookie = `${registered.setCookie.split(";")[0]!}; ${registered.setCookie.match(/flowforge_csrf=[^;]+/)?.[0] ?? ""}`;
    expect((await request(app, "GET", "/api/v1/auth/me")).status).toBe(401); expect((await request(app, "GET", "/api/v1/auth/me", undefined, cookie)).body).toMatchObject({ user: { email: "ada@example.com" }, workspaces: [expect.objectContaining({ role: "owner" })] });
    expect((await request(app, "POST", "/api/v1/auth/logout", undefined, cookie)).status).toBe(204); expect((await request(app, "GET", "/api/v1/auth/me", undefined, cookie)).status).toBe(401);
  });
  it("reports duplicate registrations and wrong passwords without revealing password data", async () => {
    const app = appWithIdentity(); const body = { name: "Ada Lovelace", email: "ada@example.com", password: "CorrectHorseBatteryStaple!42" }; await request(app, "POST", "/api/v1/auth/register", body);
    expect(await request(app, "POST", "/api/v1/auth/register", body)).toMatchObject({ status: 409, body: { error: { code: "ACCOUNT_EXISTS" } } }); expect(await request(app, "POST", "/api/v1/auth/login", { email: body.email, password: "not-the-password" })).toMatchObject({ status: 401, body: { error: { code: "INVALID_CREDENTIALS" } } });
  });
});
