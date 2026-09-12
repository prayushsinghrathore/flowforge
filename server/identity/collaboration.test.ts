import type { User } from "../../drizzle/schema";
import { describe, expect, it } from "vitest";
import { InvitationConflictError, InvitationExpiredError, InvitationNotFoundError, OwnershipProtectionError, WorkspacePermissionError } from "./errors";
import { roleHasPermission } from "./permissions";
import type { IdentityRepository } from "./repository";
import { IdentityService } from "./service";
import type { WorkspaceRole } from "./types";

function collaborationRepository() {
  const now = new Date(); const workspace = { id: "workspace-a", name: "Operations Atelier", slug: "operations-atelier", ownerId: 1, description: null, timezone: "UTC", executionDefaults: "{}", themePreference: "system" as const, createdAt: now, updatedAt: now };
  const users = new Map<number, User>([[1, { id: 1, openId: null, email: "owner@example.com", name: "Owner", passwordHash: "", status: "active", loginMethod: "password", role: "user", createdAt: now, updatedAt: now, lastSignedIn: now }], [2, { id: 2, openId: null, email: "member@example.com", name: "Member", passwordHash: "", status: "active", loginMethod: "password", role: "user", createdAt: now, updatedAt: now, lastSignedIn: now }], [3, { id: 3, openId: null, email: "other@example.com", name: "Other", passwordHash: "", status: "active", loginMethod: "password", role: "user", createdAt: now, updatedAt: now, lastSignedIn: now }]]);
  const members = new Map<string, { id: string; workspaceId: string; userId: number; role: WorkspaceRole; createdAt: Date }>([["workspace-a:1", { id: "member-owner", workspaceId: "workspace-a", userId: 1, role: "owner", createdAt: now }]]);
  const invitations = new Map<string, { id: string; workspaceId: string; email: string; role: "admin" | "editor" | "viewer"; createdByUserId: number; tokenHash: string; activeKey: string | null; status: "pending" | "accepted" | "revoked" | "expired"; expiresAt: Date; acceptedAt: Date | null; revokedAt: Date | null; createdAt: Date; updatedAt: Date }>();
  const repository = {
    findUserById: async (id: number) => users.get(id), findMembership: async (userId: number, workspaceId: string) => members.get(`${workspaceId}:${userId}`), findMembershipById: async (id: string, workspaceId: string) => Array.from(members.values()).find(member => member.id === id && member.workspaceId === workspaceId), findWorkspace: async (id: string) => id === workspace.id ? workspace : undefined,
    listMembers: async (workspaceId: string) => Array.from(members.values()).filter(member => member.workspaceId === workspaceId).map(member => ({ id: member.id, userId: member.userId, name: users.get(member.userId)?.name ?? "", email: users.get(member.userId)?.email ?? "", role: member.role, createdAt: member.createdAt.toISOString() })),
    findActiveInvitation: async (workspaceId: string, email: string) => Array.from(invitations.values()).find(invitation => invitation.workspaceId === workspaceId && invitation.email === email && invitation.activeKey),
    listInvitations: async (workspaceId: string) => Array.from(invitations.values()).filter(invitation => invitation.workspaceId === workspaceId).map(invitation => ({ id: invitation.id, workspaceId: invitation.workspaceId, email: invitation.email, role: invitation.role, createdByUserId: invitation.createdByUserId, status: invitation.status, expiresAt: invitation.expiresAt.toISOString(), createdAt: invitation.createdAt.toISOString(), updatedAt: invitation.updatedAt.toISOString(), ...(invitation.acceptedAt ? { acceptedAt: invitation.acceptedAt.toISOString() } : {}), ...(invitation.revokedAt ? { revokedAt: invitation.revokedAt.toISOString() } : {}) })),
    createInvitation: async (input: { id: string; workspaceId: string; email: string; role: "admin" | "editor" | "viewer"; createdByUserId: number; tokenHash: string; activeKey: string; expiresAt: Date }) => { if (Array.from(invitations.values()).some(invitation => invitation.activeKey === input.activeKey && invitation.expiresAt.getTime() > Date.now())) throw new Error("ACTIVE_INVITATION_EXISTS"); const invitation = { ...input, status: "pending" as const, acceptedAt: null, revokedAt: null, createdAt: new Date(), updatedAt: new Date() }; invitations.set(invitation.id, invitation); return invitation; },
    replaceInvitation: async (input: { id: string; workspaceId: string; invitationId: string; email: string; role: "admin" | "editor" | "viewer"; createdByUserId: number; tokenHash: string; activeKey: string; expiresAt: Date }) => { const previous = invitations.get(input.invitationId); if (!previous || previous.status !== "pending") return undefined; previous.status = "revoked"; previous.activeKey = null; previous.revokedAt = new Date(); const replacement = { id: input.id, workspaceId: input.workspaceId, email: input.email, role: input.role, createdByUserId: input.createdByUserId, tokenHash: input.tokenHash, activeKey: input.activeKey, expiresAt: input.expiresAt, status: "pending" as const, acceptedAt: null, revokedAt: null, createdAt: new Date(), updatedAt: new Date() }; invitations.set(replacement.id, replacement); return replacement; },
    findInvitationByTokenHash: async (hash: string) => Array.from(invitations.values()).find(invitation => invitation.tokenHash === hash),
    closeInvitation: async (id: string, status: "accepted" | "revoked" | "expired") => { const invitation = invitations.get(id); if (invitation) { invitation.status = status; invitation.activeKey = null; invitation.updatedAt = new Date(); } },
    acceptInvitation: async (input: { invitationId: string; userId: number; membershipId: string; role: "admin" | "editor" | "viewer" }) => { const invitation = invitations.get(input.invitationId); if (!invitation) return { invitation: undefined, alreadyMember: false }; const existing = members.get(`${invitation.workspaceId}:${input.userId}`); if (!existing) members.set(`${invitation.workspaceId}:${input.userId}`, { id: input.membershipId, workspaceId: invitation.workspaceId, userId: input.userId, role: input.role, createdAt: new Date() }); invitation.status = "accepted"; invitation.activeKey = null; invitation.acceptedAt = new Date(); return { invitation, alreadyMember: Boolean(existing) }; },
    transferOwnership: async (workspaceId: string, previousOwnerMemberId: string, nextOwnerMemberId: string) => { const previous = Array.from(members.values()).find(member => member.id === previousOwnerMemberId && member.workspaceId === workspaceId)!; const next = Array.from(members.values()).find(member => member.id === nextOwnerMemberId && member.workspaceId === workspaceId)!; next.role = "owner"; previous.role = "admin"; workspace.ownerId = next.userId; },
  } as unknown as IdentityRepository;
  return { repository, invitations, members };
}

describe("Phase 4A collaboration service", () => {
  it("enforces the role permission matrix", () => {
    expect(roleHasPermission("owner", "ownership:transfer")).toBe(true); expect(roleHasPermission("admin", "members:manage")).toBe(true); expect(roleHasPermission("admin", "ownership:transfer")).toBe(false); expect(roleHasPermission("editor", "workflow:write")).toBe(true); expect(roleHasPermission("viewer", "workflow:write")).toBe(false); expect(roleHasPermission("viewer", "execution:read")).toBe(true);
  });

  it("stores only a token hash, prevents duplicates, rejects expiry, and accepts an invitation once with its assigned role", async () => {
    const { repository, invitations, members } = collaborationRepository(); const service = new IdentityService(repository);
    const created = await service.createInvitation(1, "workspace-a", { email: "member@example.com", role: "viewer" }); const stored = Array.from(invitations.values())[0]!;
    expect(stored.tokenHash).not.toBe(created.token); expect(stored.tokenHash).toHaveLength(64); expect(stored.activeKey).toBe("workspace-a:member@example.com");
    await expect(service.createInvitation(1, "workspace-a", { email: "member@example.com", role: "viewer" })).rejects.toBeInstanceOf(InvitationConflictError);
    const resent = await service.resendInvitation(1, "workspace-a", created.invitation.id); expect(resent.token).not.toBe(created.token); await expect(service.acceptInvitation(2, created.token)).rejects.toBeInstanceOf(InvitationNotFoundError); const accepted = await service.acceptInvitation(2, resent.token); expect(accepted.role).toBe("viewer"); expect(members.get("workspace-a:2")?.role).toBe("viewer"); await expect(service.acceptInvitation(2, resent.token)).rejects.toBeInstanceOf(InvitationNotFoundError);
    const expiring = await service.createInvitation(1, "workspace-a", { email: "other@example.com", role: "editor" }); const expired = Array.from(invitations.values()).find(invitation => invitation.email === "other@example.com")!; expired.expiresAt = new Date(Date.now() - 1); await expect(service.acceptInvitation(3, expiring.token)).rejects.toBeInstanceOf(InvitationExpiredError);
  });

  it("protects the owner membership from self-removal and non-transfer role changes", async () => {
    const { repository } = collaborationRepository(); const service = new IdentityService(repository);
    await expect(service.removeMember(1, "workspace-a", "member-owner")).rejects.toBeInstanceOf(OwnershipProtectionError);
    await expect(service.changeMemberRole(1, "workspace-a", "member-owner", "admin")).rejects.toBeInstanceOf(WorkspacePermissionError);
  });

  it("transfers ownership safely and retains exactly one owner", async () => {
    const { repository, members } = collaborationRepository(); const service = new IdentityService(repository); const invitation = await service.createInvitation(1, "workspace-a", { email: "member@example.com", role: "editor" }); await service.acceptInvitation(2, invitation.token); const member = members.get("workspace-a:2")!;
    const previousOwnerView = await service.transferOwnership(1, "workspace-a", member.id);
    expect(previousOwnerView).toMatchObject({ ownerId: 2, role: "admin" }); expect(member.role).toBe("owner"); expect(Array.from(members.values()).filter(item => item.role === "owner")).toHaveLength(1);
  });
});
