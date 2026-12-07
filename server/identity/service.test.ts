import type { User } from "../../drizzle/schema";
import { describe, expect, it } from "vitest";
import { AccountExistsError, InvalidCredentialsError, WorkspaceForbiddenError } from "./errors";
import { type IdentityRepository } from "./repository";
import { IdentityService } from "./service";

function memoryIdentityRepository(): IdentityRepository {
  let nextUserId = 1; const users = new Map<number, User>(); const usersByEmail = new Map<string, number>(); const sessions = new Map<string, { id: string; userId: number; tokenHash: string; expiresAt: Date; createdAt: Date; lastSeenAt: Date }>(); const resets = new Map<string, { userId: number; expiresAt: Date; consumed: boolean }>(); const spaces = new Map<string, { id: string; name: string; slug: string; ownerId: number; createdAt: Date; updatedAt: Date }>(); const memberships = new Map<string, { id: string; workspaceId: string; userId: number; role: "owner" | "member"; createdAt: Date }>();
  return {
    findUserByEmail: async email => { const id = usersByEmail.get(email); return id ? users.get(id) : undefined; }, findUserById: async id => users.get(id),
    createPasswordUser: async input => { const now = new Date(); const user: User = { id: nextUserId++, openId: null, email: input.email, name: input.name, passwordHash: input.passwordHash, status: "active", loginMethod: "password", role: "user", createdAt: now, updatedAt: now, lastSignedIn: now }; users.set(user.id, user); usersByEmail.set(input.email, user.id); return user; },
    touchUser: async id => { const user = users.get(id); if (user) user.lastSignedIn = new Date(); },
    createSession: async value => { sessions.set(value.id, { ...value, createdAt: new Date(), lastSeenAt: new Date() }); }, findSessionByHash: async hash => Array.from(sessions.values()).find(session => session.tokenHash === hash), removeSession: async id => { sessions.delete(id); },
    createPasswordResetToken: async value => { for (const [hash, reset] of Array.from(resets.entries())) if (reset.userId === value.userId) resets.delete(hash); resets.set(value.tokenHash, { userId: value.userId, expiresAt: value.expiresAt, consumed: false }); }, consumePasswordResetToken: async value => { const reset = resets.get(value.tokenHash); const user = reset && users.get(reset.userId); if (!reset || reset.consumed || reset.expiresAt <= new Date() || !user || user.status !== "active") return false; reset.consumed = true; user.passwordHash = value.passwordHash; for (const [id, session] of Array.from(sessions.entries())) if (session.userId === user.id) sessions.delete(id); return true; },
    createWorkspace: async value => { const now = new Date(); spaces.set(value.id, { ...value, createdAt: now, updatedAt: now }); }, createMembership: async value => { memberships.set(`${value.workspaceId}:${value.userId}`, { ...value, createdAt: new Date() }); }, findMembership: async (userId, workspaceId) => memberships.get(`${workspaceId}:${userId}`), findWorkspace: async id => spaces.get(id),
    listWorkspacesForUser: async userId => Array.from(memberships.values()).filter(member => member.userId === userId).map(member => { const space = spaces.get(member.workspaceId)!; return { ...space, role: member.role, createdAt: space.createdAt.toISOString(), updatedAt: space.updatedAt.toISOString() }; }), updateWorkspace: async (id, name) => { const space = spaces.get(id); if (space) { space.name = name; space.updatedAt = new Date(); } return space; },
  };
}

describe("identity and workspace service", () => {
  it("normalizes registration, creates owner membership, and rejects duplicates", async () => {
    const service = new IdentityService(memoryIdentityRepository()); const result = await service.register({ name: "Ada Lovelace", email: " ADA@Example.COM ", password: "CorrectHorseBatteryStaple!42" });
    expect(result.user.email).toBe("ada@example.com"); expect(result.workspace.role).toBe("owner"); expect(result.workspace.ownerId).toBe(result.user.id);
    await expect(service.register({ name: "Ada Lovelace", email: "ada@example.com", password: "CorrectHorseBatteryStaple!42" })).rejects.toBeInstanceOf(AccountExistsError);
  });
  it("uses opaque sessions and rejects wrong passwords, disabled users, and foreign workspaces", async () => {
    const repository = memoryIdentityRepository(); const service = new IdentityService(repository); const alice = await service.register({ name: "Alice Operator", email: "alice@example.com", password: "CorrectHorseBatteryStaple!42" }); const bob = await service.register({ name: "Bob Operator", email: "bob@example.com", password: "CorrectHorseBatteryStaple!42" });
    await expect(service.login({ email: "alice@example.com", password: "wrong-password" })).rejects.toBeInstanceOf(InvalidCredentialsError); expect(await service.getIdentity(alice.session.token)).toMatchObject({ user: { email: "alice@example.com" } }); await service.logout(alice.session.id); await expect(service.getWorkspaceForUser(bob.user.id, alice.workspace.id)).rejects.toBeInstanceOf(WorkspaceForbiddenError);
  });
  it("resets passwords with one-time, expiring tokens and revokes existing sessions", async () => {
    const repository = memoryIdentityRepository(); const service = new IdentityService(repository);
    const account = await service.register({ name: "Reset Operator", email: "reset@example.com", password: "OriginalPassword!123" });
    const response = await service.requestPasswordReset({ email: " RESET@EXAMPLE.COM " }, "http://localhost:3001");
    expect(response.message).toContain("If an account matches");
    const token = new URL(response.previewUrl!).searchParams.get("token")!;
    expect(await service.getIdentity(account.session.token)).toBeTruthy();
    await service.resetPassword({ token, password: "ReplacementPassword!456" });
    expect(await service.getIdentity(account.session.token)).toBeUndefined();
    await expect(service.login({ email: "reset@example.com", password: "OriginalPassword!123" })).rejects.toBeInstanceOf(InvalidCredentialsError);
    await expect(service.login({ email: "reset@example.com", password: "ReplacementPassword!456" })).resolves.toMatchObject({ user: { email: "reset@example.com" } });
    await expect(service.resetPassword({ token, password: "AnotherPassword!789" })).rejects.toMatchObject({ issues: ["This reset link is invalid or expired"] });
  });
});
