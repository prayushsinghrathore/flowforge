import { createHash, randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import type { User } from "../../drizzle/schema";
import { AccountExistsError, AuthenticationRequiredError, IdentityValidationError, InvitationConflictError, InvitationExpiredError, InvitationNotFoundError, InvalidCredentialsError, OwnershipProtectionError, WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspacePermissionError, WorkspaceValidationError } from "./errors";
import { roleCanManageTarget, roleHasPermission } from "./permissions";
import { type IdentityRepository, identityRepository } from "./repository";
import { deliverPasswordReset } from "./email";
import { mfaService, MfaRequiredError } from "./mfa";
import type { IdentityContext, WorkspaceInvitationSummary, WorkspaceMemberSummary, WorkspacePermission, WorkspaceRole, WorkspaceSummary } from "./types";

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const INVITATION_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const PASSWORD_RESET_TTL_MS = 1000 * 60 * 30;
export const IDENTITY_SESSION_COOKIE = "flowforge_session";
export const IDENTITY_CSRF_COOKIE = "flowforge_csrf";

function normalizeEmail(value: unknown) { return typeof value === "string" ? value.trim().toLowerCase() : ""; }
function validateRegistration(input: unknown) {
  const value = (input && typeof input === "object" ? input : {}) as Record<string, unknown>; const email = normalizeEmail(value.email); const password = typeof value.password === "string" ? value.password : ""; const name = typeof value.name === "string" ? value.name.trim() : "";
  const issues = [!/^\S+@\S+\.\S+$/.test(email) ? "A valid email is required" : "", name.length < 2 || name.length > 120 ? "Name must be between 2 and 120 characters" : "", password.length < 12 || password.length > 200 ? "Password must be between 12 and 200 characters" : ""].filter(Boolean);
  if (issues.length) throw new IdentityValidationError(issues); return { email, password, name };
}
function validateLogin(input: unknown) { const value = (input && typeof input === "object" ? input : {}) as Record<string, unknown>; const email = normalizeEmail(value.email); const password = typeof value.password === "string" ? value.password : ""; const mfaCode = typeof value.mfaCode === "string" ? value.mfaCode : undefined; if (!/^\S+@\S+\.\S+$/.test(email) || !password) throw new IdentityValidationError(["Email and password are required"]); return { email, password, mfaCode }; }
function slugify(name: string) { return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 68) || "workspace"; }
function validateWorkspaceName(value: unknown) { const name = typeof value === "string" ? value.trim() : ""; if (name.length < 2 || name.length > 160) throw new WorkspaceValidationError(["Workspace name must be between 2 and 160 characters"]); return name; }
function hashToken(value: string) { return createHash("sha256").update(value).digest("hex"); }
function validateInvitation(input: unknown) { const value = (input && typeof input === "object" ? input : {}) as Record<string, unknown>; const email = normalizeEmail(value.email); const role = value.role; const issues = [!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "A valid invitation email is required" : "", role !== "admin" && role !== "editor" && role !== "viewer" ? "Invitation role must be admin, editor, or viewer" : ""].filter(Boolean); if (issues.length) throw new WorkspaceValidationError(issues); return { email, role: role as Exclude<WorkspaceRole, "owner"> }; }
function validateMemberRole(value: unknown): Exclude<WorkspaceRole, "owner"> { if (value === "admin" || value === "editor" || value === "viewer") return value; throw new WorkspaceValidationError(["Member role must be admin, editor, or viewer"]); }
function validateSettings(input: unknown) { const value = (input && typeof input === "object" ? input : {}) as Record<string, unknown>; const name = validateWorkspaceName(value.name); const description = typeof value.description === "string" ? value.description.trim() : ""; const timezone = typeof value.timezone === "string" ? value.timezone.trim() : ""; const themePreference = value.themePreference; const executionDefaults = value.executionDefaults && typeof value.executionDefaults === "object" && !Array.isArray(value.executionDefaults) ? value.executionDefaults : {}; const issues = [description.length > 1000 ? "Workspace description must be 1000 characters or fewer" : "", timezone.length < 1 || timezone.length > 64 ? "A valid timezone is required" : "", themePreference !== "system" && themePreference !== "light" && themePreference !== "dark" ? "Theme preference must be system, light, or dark" : ""].filter(Boolean); try { Intl.DateTimeFormat("en-US", { timeZone: timezone }); } catch { issues.push("Timezone must be a valid IANA timezone"); } const defaults = JSON.stringify(executionDefaults); if (defaults.length > 2048) issues.push("Execution defaults are too large"); if (issues.length) throw new WorkspaceValidationError(issues); return { name, ...(description ? { description } : {}), timezone, executionDefaults: defaults, themePreference: themePreference as "system" | "light" | "dark" }; }

export class IdentityService {
  constructor(private readonly repository: IdentityRepository = identityRepository) {}
  async register(input: unknown) {
    const registration = validateRegistration(input); if (await this.repository.findUserByEmail(registration.email)) throw new AccountExistsError();
    const passwordHash = await bcrypt.hash(registration.password, 12);
    let user: User;
    try { user = await this.repository.createPasswordUser({ email: registration.email, name: registration.name, passwordHash }); } catch (error) { if (error instanceof Error && /duplicate|unique/i.test(error.message)) throw new AccountExistsError(); throw error; }
    const workspace = await this.createWorkspaceForUser(user.id, `${registration.name}'s Workshop`);
    const session = await this.createSession(user.id);
    return { user, workspace, session };
  }
  async login(input: unknown) {
    const login = validateLogin(input); const user = await this.repository.findUserByEmail(login.email);
    if (!user?.passwordHash || user.status !== "active" || !(await bcrypt.compare(login.password, user.passwordHash))) throw new InvalidCredentialsError();
    if (await mfaService.required(user.id)) { if (!login.mfaCode) throw new MfaRequiredError(); await mfaService.verify(user.id, login.mfaCode); }
    await this.repository.touchUser(user.id); const session = await this.createSession(user.id); const workspaces = await this.repository.listWorkspacesForUser(user.id); return { user, workspaces, session };
  }
  async requestPasswordReset(input: unknown, requestOrigin: string) {
    const value = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
    const email = normalizeEmail(value.email);
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new IdentityValidationError(["A valid email is required"]);
    const user = await this.repository.findUserByEmail(email);
    let previewUrl: string | undefined;
    if (user?.passwordHash && user.status === "active") {
      const token = randomBytes(32).toString("base64url");
      await this.repository.createPasswordResetToken({ tokenHash: hashToken(token), userId: user.id, expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS) });
      try {
        const delivery = await deliverPasswordReset(email, token, requestOrigin);
        if (delivery.mode === "development-preview") previewUrl = delivery.resetUrl;
      } catch (error) {
        // Keep the public response indistinguishable for existing and unknown accounts.
        console.error("[Identity] password recovery delivery failed", error instanceof Error ? error.name : "unknown error");
      }
    }
    return { message: "If an account matches that address, password reset instructions will be sent." , ...(previewUrl ? { previewUrl } : {}) };
  }
  async resetPassword(input: unknown) {
    const value = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
    const token = typeof value.token === "string" ? value.token : "";
    const password = typeof value.password === "string" ? value.password : "";
    if (password.length < 12 || password.length > 200) throw new IdentityValidationError(["Password must be between 12 and 200 characters"]);
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw new IdentityValidationError(["This reset link is invalid or expired"]);
    const updated = await this.repository.consumePasswordResetToken({ tokenHash: hashToken(token), passwordHash: await bcrypt.hash(password, 12) });
    if (!updated) throw new IdentityValidationError(["This reset link is invalid or expired"]);
    return { message: "Password updated. Please sign in again." };
  }
  async loginFederated(input: { openId: string; email: string; name: string }) {
    const existing = await this.repository.findUserByOpenId(input.openId);
    let user = existing;
    if (!user) {
      const byEmail = await this.repository.findUserByEmail(input.email);
      if (byEmail) throw new AccountExistsError();
      user = await this.repository.createFederatedUser(input);
      await this.createWorkspaceForUser(user.id, `${input.name}'s Workshop`);
    }
    if (user.status !== "active") throw new AuthenticationRequiredError();
    await this.repository.touchUser(user.id);
    return { user, workspaces: await this.repository.listWorkspacesForUser(user.id), session: await this.createSession(user.id) };
  }
  async createSession(userId: number) { const token = randomBytes(32).toString("base64url"); const expiresAt = new Date(Date.now() + SESSION_TTL_MS); const id = randomUUID(); await this.repository.createSession({ id, userId, tokenHash: hashToken(token), expiresAt }); return { id, token, expiresAt }; }
  async getIdentity(rawToken: string | undefined): Promise<IdentityContext | undefined> {
    if (!rawToken) return undefined; const session = await this.repository.findSessionByHash(hashToken(rawToken)); if (!session || session.expiresAt.getTime() <= Date.now()) { if (session) await this.repository.removeSession(session.id); return undefined; }
    const user = await this.repository.findUserById(session.userId); if (!user || user.status !== "active") return undefined; return { user, sessionId: session.id };
  }
  async logout(sessionId: string | undefined) { if (sessionId) await this.repository.removeSession(sessionId); }
  async listWorkspaces(userId: number) { return this.repository.listWorkspacesForUser(userId); }
  async createWorkspaceForUser(userId: number, nameInput: unknown): Promise<WorkspaceSummary> {
    const name = validateWorkspaceName(nameInput); const id = randomUUID(); const slug = `${slugify(name)}-${id.slice(0, 8)}`; await this.repository.createWorkspace({ id, name, slug, ownerId: userId }); await this.repository.createMembership({ id: randomUUID(), workspaceId: id, userId, role: "owner" }); const workspace = await this.getWorkspaceForUser(userId, id); return workspace;
  }
  async getWorkspaceForUser(userId: number, workspaceId: string) { const membership = await this.repository.findMembership(userId, workspaceId); if (!membership) throw new WorkspaceForbiddenError(); const workspace = await this.repository.findWorkspace(workspaceId); if (!workspace) throw new WorkspaceNotFoundError(); return { id: workspace.id, name: workspace.name, slug: workspace.slug, ownerId: workspace.ownerId, role: membership.role, ...(workspace.description ? { description: workspace.description } : {}), timezone: workspace.timezone, executionDefaults: workspace.executionDefaults, themePreference: workspace.themePreference, createdAt: workspace.createdAt.toISOString(), updatedAt: workspace.updatedAt.toISOString() } satisfies WorkspaceSummary; }
  async renameWorkspace(userId: number, workspaceId: string, nameInput: unknown) { const workspace = await this.getWorkspaceForUser(userId, workspaceId); if (workspace.role !== "owner") throw new WorkspaceForbiddenError(); const name = validateWorkspaceName(nameInput); await this.repository.updateWorkspace(workspaceId, name); return this.getWorkspaceForUser(userId, workspaceId); }
  async requireWorkspacePermission(userId: number, workspaceId: string, permission: WorkspacePermission) { const workspace = await this.getWorkspaceForUser(userId, workspaceId); if (!roleHasPermission(workspace.role, permission)) throw new WorkspacePermissionError(); return workspace; }
  async updateWorkspaceSettings(userId: number, workspaceId: string, input: unknown) { await this.requireWorkspacePermission(userId, workspaceId, "workspace:manage"); const settings = validateSettings(input); await this.repository.updateWorkspaceSettings(workspaceId, settings); return this.getWorkspaceForUser(userId, workspaceId); }
  async listMembers(userId: number, workspaceId: string): Promise<WorkspaceMemberSummary[]> { await this.requireWorkspacePermission(userId, workspaceId, "members:manage"); return this.repository.listMembers(workspaceId); }
  async createInvitation(userId: number, workspaceId: string, input: unknown) {
    await this.requireWorkspacePermission(userId, workspaceId, "members:manage"); const invitationInput = validateInvitation(input); const members = await this.repository.listMembers(workspaceId); if (members.some(member => member.email === invitationInput.email)) throw new InvitationConflictError(); const token = randomBytes(32).toString("base64url"); let invitation; try { invitation = await this.repository.createInvitation({ id: randomUUID(), workspaceId, email: invitationInput.email, role: invitationInput.role, createdByUserId: userId, tokenHash: hashToken(token), activeKey: `${workspaceId}:${invitationInput.email}`, expiresAt: new Date(Date.now() + INVITATION_TTL_MS) }); } catch (error) { if (error instanceof Error && /ACTIVE_INVITATION_EXISTS|duplicate|unique/i.test(error.message)) throw new InvitationConflictError(); throw error; } if (!invitation) throw new Error("Invitation creation failed"); return { invitation: this.toInvitationSummary(invitation), token };
  }
  async listInvitations(userId: number, workspaceId: string): Promise<WorkspaceInvitationSummary[]> { await this.requireWorkspacePermission(userId, workspaceId, "members:manage"); const invitations = await this.repository.listInvitations(workspaceId); const now = Date.now(); for (const invitation of invitations) if (invitation.status === "pending" && new Date(invitation.expiresAt).getTime() <= now) await this.repository.closeInvitation(invitation.id, "expired"); return this.repository.listInvitations(workspaceId); }
  async revokeInvitation(userId: number, workspaceId: string, invitationId: string) { await this.requireWorkspacePermission(userId, workspaceId, "members:manage"); const invitation = (await this.repository.listInvitations(workspaceId)).find(item => item.id === invitationId); if (!invitation) throw new InvitationNotFoundError(); if (invitation.status !== "pending") throw new InvitationConflictError(); await this.repository.closeInvitation(invitation.id, "revoked"); }
  async resendInvitation(userId: number, workspaceId: string, invitationId: string) { await this.requireWorkspacePermission(userId, workspaceId, "members:manage"); const invitation = (await this.repository.listInvitations(workspaceId)).find(item => item.id === invitationId); if (!invitation) throw new InvitationNotFoundError(); if (invitation.status !== "pending") throw new InvitationConflictError(); const token = randomBytes(32).toString("base64url"); const replacement = await this.repository.replaceInvitation({ id: randomUUID(), workspaceId, invitationId, email: invitation.email, role: invitation.role, createdByUserId: userId, tokenHash: hashToken(token), activeKey: `${workspaceId}:${invitation.email}`, expiresAt: new Date(Date.now() + INVITATION_TTL_MS) }); if (!replacement) throw new InvitationConflictError(); return { invitation: this.toInvitationSummary(replacement), token }; }
  async acceptInvitation(userId: number, rawToken: unknown) { const token = typeof rawToken === "string" ? rawToken : ""; if (!token) throw new InvitationNotFoundError(); const invitation = await this.repository.findInvitationByTokenHash(hashToken(token)); if (!invitation) throw new InvitationNotFoundError(); if (invitation.status !== "pending") throw new InvitationNotFoundError(); if (invitation.expiresAt.getTime() <= Date.now()) { await this.repository.closeInvitation(invitation.id, "expired"); throw new InvitationExpiredError(); } const user = await this.repository.findUserById(userId); if (!user || normalizeEmail(user.email) !== invitation.email) throw new WorkspaceForbiddenError(); const result = await this.repository.acceptInvitation({ invitationId: invitation.id, userId, membershipId: randomUUID(), role: invitation.role }); if (!result.invitation) throw new InvitationNotFoundError(); return this.getWorkspaceForUser(userId, invitation.workspaceId); }
  async changeMemberRole(userId: number, workspaceId: string, memberId: string, roleInput: unknown) { const actor = await this.requireWorkspacePermission(userId, workspaceId, "members:manage"); const target = await this.repository.findMembershipById(memberId, workspaceId); if (!target) throw new WorkspaceNotFoundError(); if (!roleCanManageTarget(actor.role, target.role)) throw new WorkspacePermissionError(); const role = validateMemberRole(roleInput); await this.repository.updateMembershipRole(memberId, workspaceId, role); return this.repository.listMembers(workspaceId); }
  async removeMember(userId: number, workspaceId: string, memberId: string) { const actor = await this.requireWorkspacePermission(userId, workspaceId, "members:manage"); const target = await this.repository.findMembershipById(memberId, workspaceId); if (!target) throw new WorkspaceNotFoundError(); if (target.userId === userId) throw new OwnershipProtectionError("Members cannot remove themselves"); if (!roleCanManageTarget(actor.role, target.role)) throw new WorkspacePermissionError(); await this.repository.removeMembership(memberId, workspaceId); }
  async transferOwnership(userId: number, workspaceId: string, memberId: string) { const actor = await this.requireWorkspacePermission(userId, workspaceId, "ownership:transfer"); const members = await this.repository.listMembers(workspaceId); const currentOwner = members.find(member => member.userId === userId && member.role === "owner"); const target = members.find(member => member.id === memberId); if (!currentOwner || !target || target.role === "owner") throw new OwnershipProtectionError("Ownership must be transferred to another workspace member"); await this.repository.transferOwnership(workspaceId, currentOwner.id, target.id); return this.getWorkspaceForUser(userId, workspaceId); }
  async requireIdentity(context: IdentityContext | undefined) { if (!context) throw new AuthenticationRequiredError(); return context; }
  async beginMfa(userId: number, email: string) { return mfaService.begin(userId, email); }
  async confirmMfa(userId: number, code: unknown) { return mfaService.confirm(userId, code); }
  async disableMfa(userId: number, code: unknown) { return mfaService.disable(userId, code); }
  private toInvitationSummary(invitation: NonNullable<Awaited<ReturnType<IdentityRepository["createInvitation"]>>>) { return { id: invitation.id, workspaceId: invitation.workspaceId, email: invitation.email, role: invitation.role, createdByUserId: invitation.createdByUserId, status: invitation.status, expiresAt: invitation.expiresAt.toISOString(), createdAt: invitation.createdAt.toISOString(), updatedAt: invitation.updatedAt.toISOString() } satisfies WorkspaceInvitationSummary; }
}
