export type SafeUser = Readonly<{ id: number; email: string; name: string; status: "active" | "disabled"; createdAt: string; updatedAt: string }>;
export type WorkspaceRole = "owner" | "admin" | "editor" | "viewer";
export type Workspace = Readonly<{ id: string; name: string; slug: string; role: WorkspaceRole; ownerId: number; description?: string; timezone: string; executionDefaults: string; themePreference: "system" | "light" | "dark"; createdAt: string; updatedAt: string }>;
export type WorkspaceMember = Readonly<{ id: string; userId: number; name: string; email: string; role: WorkspaceRole; createdAt: string }>;
export type WorkspaceInvitation = Readonly<{ id: string; workspaceId: string; email: string; role: Exclude<WorkspaceRole, "owner">; createdByUserId: number; status: "pending" | "accepted" | "revoked" | "expired"; expiresAt: string; createdAt: string; updatedAt: string; acceptedAt?: string; revokedAt?: string }>;
export type WorkspaceSettingsInput = Readonly<{ name: string; description?: string; timezone: string; executionDefaults: Record<string, unknown>; themePreference: "system" | "light" | "dark" }>;

export class IdentityApiError extends Error { constructor(message: string, public readonly status: number, public readonly issues: readonly string[] = [], public readonly code?: string) { super(message); this.name = "IdentityApiError"; } }

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, credentials: "same-origin", headers: { ...csrfHeaders(), ...(init?.body ? { "content-type": "application/json" } : {}), ...(init?.headers ?? {}) } });
  const body = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) { const error = body?.error; throw new IdentityApiError(error?.message ?? "The identity request failed", response.status, error?.issues ?? [], error?.code); }
  return body as T;
}

export const identityApi = {
  me: () => request<{ user: SafeUser; workspaces: Workspace[] }>("/api/v1/auth/me"),
  login: (input: { email: string; password: string; mfaCode?: string }) => request<{ user: SafeUser; workspaces: Workspace[] }>("/api/v1/auth/login", { method: "POST", body: JSON.stringify(input) }),
  authConfig: () => request<{ oidcEnabled: boolean; mfaAvailable: boolean; passwordRecoveryAvailable: boolean }>("/api/v1/auth/config"),
  requestPasswordReset: (email: string) => request<{ message: string; previewUrl?: string }>("/api/v1/auth/password-reset/request", { method: "POST", body: JSON.stringify({ email }) }),
  confirmPasswordReset: (token: string, password: string) => request<{ message: string }>("/api/v1/auth/password-reset/confirm", { method: "POST", body: JSON.stringify({ token, password }) }),
  register: (input: { name: string; email: string; password: string }) => request<{ user: SafeUser; workspace: Workspace; workspaces: Workspace[] }>("/api/v1/auth/register", { method: "POST", body: JSON.stringify(input) }),
  logout: () => request<void>("/api/v1/auth/logout", { method: "POST" }),
  createWorkspace: (name: string) => request<{ workspace: Workspace }>("/api/v1/workspaces", { method: "POST", body: JSON.stringify({ name }) }),
  updateWorkspaceSettings: (workspaceId: string, input: WorkspaceSettingsInput) => request<{ workspace: Workspace }>(`/api/v1/workspaces/${workspaceId}/settings`, { method: "PATCH", body: JSON.stringify(input) }),
  members: (workspaceId: string) => request<{ members: WorkspaceMember[] }>(`/api/v1/workspaces/${workspaceId}/members`),
  changeMemberRole: (workspaceId: string, memberId: string, role: Exclude<WorkspaceRole, "owner">) => request<{ members: WorkspaceMember[] }>(`/api/v1/workspaces/${workspaceId}/members/${memberId}`, { method: "PATCH", body: JSON.stringify({ role }) }),
  removeMember: (workspaceId: string, memberId: string) => request<void>(`/api/v1/workspaces/${workspaceId}/members/${memberId}`, { method: "DELETE" }),
  transferOwnership: (workspaceId: string, memberId: string) => request<{ workspace: Workspace }>(`/api/v1/workspaces/${workspaceId}/ownership-transfer`, { method: "POST", body: JSON.stringify({ memberId }) }),
  invitations: (workspaceId: string) => request<{ invitations: WorkspaceInvitation[] }>(`/api/v1/workspaces/${workspaceId}/invitations`),
  invite: (workspaceId: string, input: { email: string; role: Exclude<WorkspaceRole, "owner"> }) => request<{ invitation: WorkspaceInvitation; delivery: { mode: "development-preview"; token: string } }>(`/api/v1/workspaces/${workspaceId}/invitations`, { method: "POST", body: JSON.stringify(input) }),
  revokeInvitation: (workspaceId: string, invitationId: string) => request<void>(`/api/v1/workspaces/${workspaceId}/invitations/${invitationId}/revoke`, { method: "POST" }),
  resendInvitation: (workspaceId: string, invitationId: string) => request<{ invitation: WorkspaceInvitation; delivery: { mode: "development-preview"; token: string } }>(`/api/v1/workspaces/${workspaceId}/invitations/${invitationId}/resend`, { method: "POST" }),
  acceptInvitation: (token: string) => request<{ workspace: Workspace }>("/api/v1/workspaces/invitations/accept", { method: "POST", body: JSON.stringify({ token }) }),
  mfaStatus: () => request<{ enabled: boolean }>("/api/v1/auth/mfa/status"),
  beginMfa: () => request<{ secret: string; recoveryCodes: string[]; otpauthUrl: string }>("/api/v1/auth/mfa/enroll", { method: "POST" }),
  confirmMfa: (code: string) => request<void>("/api/v1/auth/mfa/confirm", { method: "POST", body: JSON.stringify({ code }) }),
  disableMfa: (code: string) => request<void>("/api/v1/auth/mfa/disable", { method: "POST", body: JSON.stringify({ code }) }),
};

export function csrfHeaders(): Record<string, string> {
  if (typeof document === "undefined") return {};
  const token = document.cookie.split(";").map(value => value.trim()).find(value => value.startsWith("flowforge_csrf="))?.slice("flowforge_csrf=".length);
  return token ? { "x-csrf-token": decodeURIComponent(token) } : {};
}

export function workspaceHeaders(workspaceId: string, contentType = false) { return { ...csrfHeaders(), ...(contentType ? { "content-type": "application/json" } : {}), "x-flowforge-workspace": workspaceId }; }
