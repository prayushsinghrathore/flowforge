import { and, desc, eq, inArray } from "drizzle-orm";
import { authSessions, userMfa, users, workspaceInvitations, workspaceMembers, workspaces } from "../../drizzle/schema";
import { getDb } from "../db";
import { WorkflowStorageUnavailableError } from "../workflows/repository";
import type { WorkspaceInvitationSummary, WorkspaceMemberSummary, WorkspaceRole, WorkspaceSummary } from "./types";

type DbUser = typeof users.$inferSelect;
type DbSession = typeof authSessions.$inferSelect;

const localUsers = new Map<number, DbUser>();
const localEmails = new Map<string, number>();
const localSessions = new Map<string, DbSession>();
const localMfa = new Map<number, typeof userMfa.$inferSelect>();
const localWorkspaces = new Map<string, typeof workspaces.$inferSelect>();
const localMembers = new Map<string, typeof workspaceMembers.$inferSelect>();
let localUserId = 1;
const localOnly = () => process.env.NODE_ENV !== "production" && !process.env.DATABASE_URL;

async function database() { const db = await getDb(); if (!db) throw new WorkflowStorageUnavailableError(); return db; }

export const identityRepository = {
  async findUserByEmail(email: string) { if (localOnly()) { const id = localEmails.get(email); return id ? localUsers.get(id) : undefined; } const db = await database(); const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1); return user; },
  async findUserByOpenId(openId: string) { if (localOnly()) return Array.from(localUsers.values()).find(user => user.openId === openId); const db = await database(); const [user] = await db.select().from(users).where(eq(users.openId, openId)).limit(1); return user; },
  async findUserById(id: number) { if (localOnly()) return localUsers.get(id); const db = await database(); const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1); return user; },
  async createPasswordUser(input: { email: string; name: string; passwordHash: string }) {
    if (localOnly()) { const now = new Date(); const user = { id: localUserId++, openId: null, email: input.email, name: input.name, passwordHash: input.passwordHash, status: "active" as const, loginMethod: "password", role: "user" as const, createdAt: now, updatedAt: now, lastSignedIn: now }; localUsers.set(user.id, user); localEmails.set(input.email, user.id); return user; }
    const db = await database();
    await db.insert(users).values({ email: input.email, name: input.name, passwordHash: input.passwordHash, status: "active", loginMethod: "password", role: "user", lastSignedIn: new Date() });
    const created = await this.findUserByEmail(input.email); if (!created) throw new Error("User creation failed"); return created;
  },
  async createFederatedUser(input: { openId: string; email: string; name: string }) {
    if (localOnly()) { const now = new Date(); const user = { id: localUserId++, openId: input.openId, email: input.email, name: input.name, passwordHash: null, status: "active" as const, loginMethod: "oidc", role: "user" as const, createdAt: now, updatedAt: now, lastSignedIn: now }; localUsers.set(user.id, user); localEmails.set(input.email, user.id); return user; }
    const db = await database(); await db.insert(users).values({ openId: input.openId, email: input.email, name: input.name, status: "active", loginMethod: "oidc", role: "user", lastSignedIn: new Date() }); const created = await this.findUserByEmail(input.email); if (!created) throw new Error("Federated user creation failed"); return created;
  },
  async touchUser(id: number) { if (localOnly()) { const user = localUsers.get(id); if (user) localUsers.set(id, { ...user, lastSignedIn: new Date(), updatedAt: new Date() }); return; } const db = await database(); await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, id)); },
  async createSession(input: { id: string; userId: number; tokenHash: string; expiresAt: Date }) { if (localOnly()) { const now = new Date(); localSessions.set(input.id, { ...input, createdAt: now, lastSeenAt: now }); return; } const db = await database(); await db.insert(authSessions).values({ ...input, createdAt: new Date(), lastSeenAt: new Date() }); },
  async findSessionByHash(tokenHash: string): Promise<DbSession | undefined> { if (localOnly()) return Array.from(localSessions.values()).find(session => session.tokenHash === tokenHash); const db = await database(); const [session] = await db.select().from(authSessions).where(eq(authSessions.tokenHash, tokenHash)).limit(1); return session; },
  async removeSession(id: string) { if (localOnly()) { localSessions.delete(id); return; } const db = await database(); await db.delete(authSessions).where(eq(authSessions.id, id)); },
  async getMfa(userId: number) { if (localOnly()) return localMfa.get(userId); const db = await database(); const [record] = await db.select().from(userMfa).where(eq(userMfa.userId, userId)).limit(1); return record; },
  async saveMfa(input: { userId: number; secretCiphertext: string; recoveryCodeHashes: string[]; enabled: boolean }) { const value = { ...input, recoveryCodeHashes: JSON.stringify(input.recoveryCodeHashes), createdAt: new Date(), updatedAt: new Date() }; if (localOnly()) { const current = localMfa.get(input.userId); localMfa.set(input.userId, { ...value, createdAt: current?.createdAt ?? value.createdAt }); return; } const db = await database(); await db.insert(userMfa).values(value).onDuplicateKeyUpdate({ set: { secretCiphertext: value.secretCiphertext, recoveryCodeHashes: value.recoveryCodeHashes, enabled: value.enabled, updatedAt: value.updatedAt } }); },
  async deleteMfa(userId: number) { if (localOnly()) { localMfa.delete(userId); return; } const db = await database(); await db.delete(userMfa).where(eq(userMfa.userId, userId)); },
  async createWorkspace(input: { id: string; name: string; slug: string; ownerId: number }) { if (localOnly()) { const now = new Date(); localWorkspaces.set(input.id, { ...input, description: null, timezone: "UTC", executionDefaults: "{}", themePreference: "system", createdAt: now, updatedAt: now }); return; } const db = await database(); await db.insert(workspaces).values({ ...input, createdAt: new Date(), updatedAt: new Date() }); },
  async createMembership(input: { id: string; workspaceId: string; userId: number; role: WorkspaceRole }) { if (localOnly()) { localMembers.set(input.id, { ...input, createdAt: new Date() }); return; } const db = await database(); await db.insert(workspaceMembers).values({ ...input, createdAt: new Date() }); },
  async findMembership(userId: number, workspaceId: string) { if (localOnly()) return Array.from(localMembers.values()).find(member => member.userId === userId && member.workspaceId === workspaceId); const db = await database(); const [membership] = await db.select().from(workspaceMembers).where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.workspaceId, workspaceId))).limit(1); return membership; },
  async findWorkspace(id: string) { if (localOnly()) return localWorkspaces.get(id); const db = await database(); const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, id)).limit(1); return workspace; },
  async listWorkspacesForUser(userId: number): Promise<WorkspaceSummary[]> {
    if (localOnly()) return Array.from(localMembers.values()).filter(member => member.userId === userId).flatMap(member => { const workspace = localWorkspaces.get(member.workspaceId); return workspace ? [{ id: workspace.id, name: workspace.name, slug: workspace.slug, ownerId: workspace.ownerId, role: member.role, timezone: workspace.timezone, executionDefaults: workspace.executionDefaults, themePreference: workspace.themePreference, createdAt: workspace.createdAt.toISOString(), updatedAt: workspace.updatedAt.toISOString() }] : []; });
    const db = await database(); const memberships = await db.select().from(workspaceMembers).where(eq(workspaceMembers.userId, userId));
    if (!memberships.length) return [];
    const values = await db.select().from(workspaces).where(inArray(workspaces.id, memberships.map(item => item.workspaceId))).orderBy(desc(workspaces.updatedAt));
    const roleByWorkspace = new Map(memberships.map(item => [item.workspaceId, item.role]));
    return values.map(workspace => ({ id: workspace.id, name: workspace.name, slug: workspace.slug, ownerId: workspace.ownerId, role: roleByWorkspace.get(workspace.id)!, ...(workspace.description ? { description: workspace.description } : {}), timezone: workspace.timezone, executionDefaults: workspace.executionDefaults, themePreference: workspace.themePreference, createdAt: workspace.createdAt.toISOString(), updatedAt: workspace.updatedAt.toISOString() }));
  },
  async listMembers(workspaceId: string): Promise<WorkspaceMemberSummary[]> {
    const db = await database();
    const rows = await db.select({ id: workspaceMembers.id, userId: users.id, name: users.name, email: users.email, role: workspaceMembers.role, createdAt: workspaceMembers.createdAt }).from(workspaceMembers).innerJoin(users, eq(workspaceMembers.userId, users.id)).where(eq(workspaceMembers.workspaceId, workspaceId)).orderBy(desc(workspaceMembers.createdAt));
    return rows.map(member => ({ id: member.id, userId: member.userId, name: member.name ?? "", email: member.email ?? "", role: member.role, createdAt: member.createdAt.toISOString() }));
  },
  async findMembershipById(id: string, workspaceId: string) { const db = await database(); const [membership] = await db.select().from(workspaceMembers).where(and(eq(workspaceMembers.id, id), eq(workspaceMembers.workspaceId, workspaceId))).limit(1); return membership; },
  async countOwners(workspaceId: string) { const members = await this.listMembers(workspaceId); return members.filter(member => member.role === "owner").length; },
  async updateMembershipRole(id: string, workspaceId: string, role: WorkspaceRole) { const db = await database(); await db.update(workspaceMembers).set({ role }).where(and(eq(workspaceMembers.id, id), eq(workspaceMembers.workspaceId, workspaceId))); return this.findMembershipById(id, workspaceId); },
  async removeMembership(id: string, workspaceId: string) { const db = await database(); await db.delete(workspaceMembers).where(and(eq(workspaceMembers.id, id), eq(workspaceMembers.workspaceId, workspaceId))); },
  async transferOwnership(workspaceId: string, previousOwnerMemberId: string, nextOwnerMemberId: string) {
    const db = await database();
    await db.transaction(async transaction => {
      await transaction.update(workspaceMembers).set({ role: "owner" }).where(and(eq(workspaceMembers.id, nextOwnerMemberId), eq(workspaceMembers.workspaceId, workspaceId)));
      const [next] = await transaction.select().from(workspaceMembers).where(and(eq(workspaceMembers.id, nextOwnerMemberId), eq(workspaceMembers.workspaceId, workspaceId))).limit(1);
      if (!next) throw new Error("Ownership target disappeared");
      await transaction.update(workspaceMembers).set({ role: "admin" }).where(and(eq(workspaceMembers.id, previousOwnerMemberId), eq(workspaceMembers.workspaceId, workspaceId)));
      await transaction.update(workspaces).set({ ownerId: next.userId, updatedAt: new Date() }).where(eq(workspaces.id, workspaceId));
    });
  },
  async updateWorkspaceSettings(id: string, input: { name: string; description?: string; timezone: string; executionDefaults: string; themePreference: "system" | "light" | "dark" }) { const db = await database(); await db.update(workspaces).set({ ...input, description: input.description ?? null, updatedAt: new Date() }).where(eq(workspaces.id, id)); return this.findWorkspace(id); },
  async listInvitations(workspaceId: string): Promise<WorkspaceInvitationSummary[]> {
    const db = await database(); const rows = await db.select().from(workspaceInvitations).where(eq(workspaceInvitations.workspaceId, workspaceId)).orderBy(desc(workspaceInvitations.createdAt));
    return rows.map(invitation => ({ id: invitation.id, workspaceId: invitation.workspaceId, email: invitation.email, role: invitation.role, createdByUserId: invitation.createdByUserId, status: invitation.status, expiresAt: invitation.expiresAt.toISOString(), createdAt: invitation.createdAt.toISOString(), updatedAt: invitation.updatedAt.toISOString(), ...(invitation.acceptedAt ? { acceptedAt: invitation.acceptedAt.toISOString() } : {}), ...(invitation.revokedAt ? { revokedAt: invitation.revokedAt.toISOString() } : {}) }));
  },
  async findInvitationByTokenHash(tokenHash: string) { const db = await database(); const [invitation] = await db.select().from(workspaceInvitations).where(eq(workspaceInvitations.tokenHash, tokenHash)).limit(1); return invitation; },
  async findActiveInvitation(workspaceId: string, email: string) { const db = await database(); const [invitation] = await db.select().from(workspaceInvitations).where(eq(workspaceInvitations.activeKey, `${workspaceId}:${email}`)).limit(1); return invitation; },
  async createInvitation(input: { id: string; workspaceId: string; email: string; role: Exclude<WorkspaceRole, "owner">; createdByUserId: number; tokenHash: string; activeKey: string; expiresAt: Date }) {
    const db = await database();
    return db.transaction(async transaction => {
      const [active] = await transaction.select().from(workspaceInvitations).where(eq(workspaceInvitations.activeKey, input.activeKey)).limit(1);
      if (active && active.expiresAt.getTime() > Date.now()) throw new Error("ACTIVE_INVITATION_EXISTS");
      if (active) await transaction.update(workspaceInvitations).set({ status: "expired", activeKey: null, updatedAt: new Date() }).where(eq(workspaceInvitations.id, active.id));
      await transaction.insert(workspaceInvitations).values({ ...input, status: "pending", createdAt: new Date(), updatedAt: new Date() });
      const [created] = await transaction.select().from(workspaceInvitations).where(eq(workspaceInvitations.tokenHash, input.tokenHash)).limit(1); return created;
    });
  },
  async replaceInvitation(input: { id: string; workspaceId: string; invitationId: string; email: string; role: Exclude<WorkspaceRole, "owner">; createdByUserId: number; tokenHash: string; activeKey: string; expiresAt: Date }) {
    const db = await database();
    return db.transaction(async transaction => {
      const [current] = await transaction.select().from(workspaceInvitations).where(and(eq(workspaceInvitations.id, input.invitationId), eq(workspaceInvitations.workspaceId, input.workspaceId))).limit(1);
      if (!current || current.status !== "pending") return undefined;
      await transaction.update(workspaceInvitations).set({ status: "revoked", activeKey: null, revokedAt: new Date(), updatedAt: new Date() }).where(eq(workspaceInvitations.id, current.id));
      await transaction.insert(workspaceInvitations).values({ id: input.id, workspaceId: input.workspaceId, email: input.email, role: input.role, createdByUserId: input.createdByUserId, tokenHash: input.tokenHash, activeKey: input.activeKey, expiresAt: input.expiresAt, status: "pending", createdAt: new Date(), updatedAt: new Date() });
      const [created] = await transaction.select().from(workspaceInvitations).where(eq(workspaceInvitations.tokenHash, input.tokenHash)).limit(1); return created;
    });
  },
  async closeInvitation(id: string, status: "accepted" | "revoked" | "expired") { const db = await database(); const now = new Date(); await db.update(workspaceInvitations).set({ status, activeKey: null, ...(status === "accepted" ? { acceptedAt: now } : {}), ...(status === "revoked" ? { revokedAt: now } : {}), updatedAt: now }).where(eq(workspaceInvitations.id, id)); },
  async acceptInvitation(input: { invitationId: string; userId: number; membershipId: string; role: Exclude<WorkspaceRole, "owner"> }) {
    const db = await database();
    return db.transaction(async transaction => {
      const [invitation] = await transaction.select().from(workspaceInvitations).where(eq(workspaceInvitations.id, input.invitationId)).limit(1);
      if (!invitation) return { invitation: undefined, alreadyMember: false };
      const [membership] = await transaction.select().from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, invitation.workspaceId), eq(workspaceMembers.userId, input.userId))).limit(1);
      if (!membership) await transaction.insert(workspaceMembers).values({ id: input.membershipId, workspaceId: invitation.workspaceId, userId: input.userId, role: input.role, createdAt: new Date() });
      await transaction.update(workspaceInvitations).set({ status: "accepted", activeKey: null, acceptedAt: new Date(), updatedAt: new Date() }).where(eq(workspaceInvitations.id, invitation.id));
      return { invitation, alreadyMember: Boolean(membership) };
    });
  },
  async updateWorkspace(id: string, name: string) { const db = await database(); await db.update(workspaces).set({ name, updatedAt: new Date() }).where(eq(workspaces.id, id)); return this.findWorkspace(id); },
};

export type IdentityRepository = typeof identityRepository;
