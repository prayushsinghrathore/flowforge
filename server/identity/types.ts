import type { User } from "../../drizzle/schema";

export type SafeUser = Readonly<{ id: number; email: string; name: string; status: "active" | "disabled"; createdAt: string; updatedAt: string }>;
export type WorkspaceRole = "owner" | "admin" | "editor" | "viewer";
export type WorkspacePermission = "workflow:read" | "workflow:write" | "execution:read" | "execution:run" | "members:manage" | "workspace:manage" | "ownership:transfer";
export type WorkspaceSummary = Readonly<{ id: string; name: string; slug: string; role: WorkspaceRole; ownerId: number; description?: string; timezone: string; executionDefaults: string; themePreference: "system" | "light" | "dark"; createdAt: string; updatedAt: string }>;
export type WorkspaceMemberSummary = Readonly<{ id: string; userId: number; name: string; email: string; role: WorkspaceRole; createdAt: string }>;
export type WorkspaceInvitationSummary = Readonly<{ id: string; workspaceId: string; email: string; role: Exclude<WorkspaceRole, "owner">; createdByUserId: number; status: "pending" | "accepted" | "revoked" | "expired"; expiresAt: string; createdAt: string; updatedAt: string; acceptedAt?: string; revokedAt?: string }>;
export type IdentityContext = Readonly<{ user: User; sessionId: string }>;

export function toSafeUser(user: User): SafeUser {
  return { id: user.id, email: user.email ?? "", name: user.name ?? "", status: user.status, createdAt: user.createdAt.toISOString(), updatedAt: user.updatedAt.toISOString() };
}
