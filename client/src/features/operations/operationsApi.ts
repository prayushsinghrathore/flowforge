import { csrfHeaders, workspaceHeaders } from "@/features/identity/identityApi";

export type OperationMetadata = Readonly<Record<string, string | number | boolean | null>>;
export type AuditEvent = Readonly<{ id: string; workspaceId: string; action: string; resourceType: string; resourceId?: string; metadata: OperationMetadata; createdAt: string; actor?: Readonly<{ id: number; name: string }> }>;
export type Notification = Readonly<{ id: string; workspaceId: string; type: string; title: string; body?: string; actionPath?: string; metadata: OperationMetadata; readAt?: string; createdAt: string }>;
export type NotificationPreferences = Readonly<{ inProductEnabled: boolean; executionFailureEnabled: boolean; collaborationEnabled: boolean }>;
export type ExecutionTrendPoint = Readonly<{ date: string; label: string; total: number; succeeded: number; failed: number; active: number; averageDurationMs: number | null }>;
export type HistoryPage = Readonly<{ items: AuditEvent[]; nextCursor?: string }>;
export type SearchResult = Readonly<{ type: "workflow" | "member" | "activity"; id: string; title: string; subtitle?: string; actionPath?: string; createdAt: string }>;
export type Onboarding = Readonly<{ dismissedAt?: string; completedAt?: string; isReady: boolean; steps: readonly Readonly<{ id: string; label: string; complete: boolean }>[] }>;
export type OperationsDashboard = Readonly<{ workflowCount: number; memberCount: number; executionCount: number; succeededExecutionCount: number; failedExecutionCount: number; successRate: number | null; lastExecutionAt?: string; executionTrend: readonly ExecutionTrendPoint[]; recentActivity: readonly AuditEvent[] }>;

export class OperationsApiError extends Error { constructor(message: string, public readonly status: number, public readonly issues: readonly string[] = []) { super(message); this.name = "OperationsApiError"; } }

async function request<T>(workspaceId: string, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, credentials: "same-origin", headers: { ...workspaceHeaders(workspaceId, Boolean(init?.body)), ...(init?.headers ?? {}) } });
  const body = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) { const error = body?.error; throw new OperationsApiError(error?.message ?? "The operations request failed", response.status, error?.issues ?? []); }
  return body as T;
}

async function download(workspaceId: string, path: string) {
  const response = await fetch(path, { credentials: "same-origin", headers: { ...workspaceHeaders(workspaceId), ...csrfHeaders() } });
  if (!response.ok) throw new OperationsApiError("The history export could not be created", response.status);
  return response.blob();
}

export const operationsApi = {
  dashboard: (workspaceId: string) => request<{ dashboard: OperationsDashboard }>(workspaceId, `/api/v1/operations/workspaces/${workspaceId}/dashboard`),
  activity: (workspaceId: string, limit = 12) => request<{ activity: AuditEvent[]; page: { limit: number; offset: number } }>(workspaceId, `/api/v1/operations/workspaces/${workspaceId}/activity?limit=${limit}`),
  audit: (workspaceId: string, limit = 12) => request<{ events: AuditEvent[]; page: { limit: number; offset: number } }>(workspaceId, `/api/v1/operations/workspaces/${workspaceId}/audit?limit=${limit}`),
  history: (workspaceId: string, kind: "activity" | "audit", cursor?: string) => request<HistoryPage>(workspaceId, `/api/v1/operations/workspaces/${workspaceId}/${kind}/history?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`),
  exportHistory: (workspaceId: string, kind: "activity" | "audit") => download(workspaceId, `/api/v1/operations/workspaces/${workspaceId}/${kind}/export`),
  search: (workspaceId: string, query: string) => request<{ results: SearchResult[]; query: string }>(workspaceId, `/api/v1/operations/workspaces/${workspaceId}/search?q=${encodeURIComponent(query)}`),
  onboarding: (workspaceId: string) => request<{ onboarding: Onboarding }>(workspaceId, `/api/v1/operations/workspaces/${workspaceId}/onboarding`),
  dismissOnboarding: (workspaceId: string) => request<void>(workspaceId, `/api/v1/operations/workspaces/${workspaceId}/onboarding/dismiss`, { method: "POST" }),
  notifications: (workspaceId: string) => request<{ notifications: Notification[]; unreadCount: number; page: { limit: number; offset: number } }>(workspaceId, "/api/v1/operations/notifications"),
  notificationStream: (workspaceId: string) => new EventSource(`/api/v1/operations/notifications/stream?workspace=${encodeURIComponent(workspaceId)}`, { withCredentials: true }),
  notificationPreferences: (workspaceId: string) => request<{ preferences: NotificationPreferences }>(workspaceId, "/api/v1/operations/notifications/preferences"),
  updateNotificationPreferences: (workspaceId: string, preferences: Partial<NotificationPreferences>) => request<{ preferences: NotificationPreferences }>(workspaceId, "/api/v1/operations/notifications/preferences", { method: "PATCH", body: JSON.stringify(preferences) }),
  markAllNotificationsRead: (workspaceId: string) => request<{ updated: number }>(workspaceId, "/api/v1/operations/notifications/read-all", { method: "POST" }),
  markNotificationRead: (workspaceId: string, notificationId: string) => request<void>(workspaceId, `/api/v1/operations/notifications/${notificationId}/read`, { method: "POST" }),
  dismissNotification: (workspaceId: string, notificationId: string) => request<void>(workspaceId, `/api/v1/operations/notifications/${notificationId}`, { method: "DELETE" }),
};
