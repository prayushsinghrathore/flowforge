import { randomUUID } from "node:crypto";
import { OperationsNotFoundError, OperationsValidationError } from "./errors";
import { notificationStream, type NotificationStreamPublisher } from "./notificationStream";
import { operationsRepository, type OperationsRepository } from "./repository";
import type { AuditEventSummary, ExecutionTrendPoint, NotificationPreferences, NotificationSummary, OnboardingState, OperationEventInput, OperationMetadata, OperationsAuditFilter, OperationsCursor, OperationsCursorPage, OperationsDashboard, OperationsEventWriter, OperationsPage, OperationsRepositoryAuditRow, OperationsSearchResult } from "./types";

const SENSITIVE_KEY = /(password|token|secret|session|credential|authorization|cookie)/i;
const SAFE_ACTION = /^[a-z][a-z0-9._-]{1,95}$/;
const SAFE_RESOURCE = /^[a-z][a-z0-9._-]{1,47}$/;
const defaultNotificationPreferences: NotificationPreferences = { inProductEnabled: true, executionFailureEnabled: true, collaborationEnabled: true };

function parseMetadata(value: string): OperationMetadata {
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") return {};
    return Object.fromEntries(Object.entries(parsed).filter(([key, item]) => !SENSITIVE_KEY.test(key) && (typeof item === "string" || typeof item === "number" || typeof item === "boolean" || item === null)).map(([key, item]) => [key.slice(0, 80), typeof item === "string" ? item.slice(0, 500) : item])) as OperationMetadata;
  } catch { return {}; }
}

function safeMetadata(value: OperationMetadata | undefined): OperationMetadata {
  const entries = Object.entries(value ?? {}).filter(([key, item]) => !SENSITIVE_KEY.test(key) && (typeof item === "string" || typeof item === "number" || typeof item === "boolean" || item === null)).map(([key, item]) => [key.slice(0, 80), typeof item === "string" ? item.slice(0, 500) : item]);
  const metadata = Object.fromEntries(entries) as OperationMetadata;
  if (JSON.stringify(metadata).length > 1900) throw new OperationsValidationError(["Operations metadata is too large"]);
  return metadata;
}

function page(input: Record<string, unknown>): OperationsPage {
  const limit = input.limit === undefined ? 24 : Number(input.limit);
  const offset = input.offset === undefined ? 0 : Number(input.offset);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50 || !Number.isInteger(offset) || offset < 0 || offset > 10000) throw new OperationsValidationError(["Pagination must use a limit from 1 to 50 and an offset from 0 to 10000"]);
  return { limit, offset };
}

function filterText(value: unknown, label: string, maxLength: number) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) throw new OperationsValidationError([`${label} is invalid`]);
  return value.trim();
}

function decodeCursor(value: unknown): OperationsCursor | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length > 256) throw new OperationsValidationError(["History cursor is invalid"]);
  try {
    const payload = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as { createdAt?: string; id?: string };
    const createdAt = payload.createdAt ? new Date(payload.createdAt) : undefined;
    if (!createdAt || Number.isNaN(createdAt.getTime()) || !payload.id || payload.id.length > 128) throw new Error("invalid");
    return { createdAt, id: payload.id };
  } catch { throw new OperationsValidationError(["History cursor is invalid"]); }
}

function encodeCursor(row: OperationsRepositoryAuditRow) { return Buffer.from(JSON.stringify({ createdAt: row.createdAt.toISOString(), id: row.id })).toString("base64url"); }

function cursorFilter(input: Record<string, unknown>) {
  const limit = input.limit === undefined ? 24 : Number(input.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new OperationsValidationError(["History limit must be between 1 and 100"]);
  const actorUserId = input.actorUserId === undefined ? undefined : Number(input.actorUserId);
  if (actorUserId !== undefined && (!Number.isInteger(actorUserId) || actorUserId < 1)) throw new OperationsValidationError(["Actor filter is invalid"]);
  const action = filterText(input.action, "Action filter", 96);
  const resourceType = filterText(input.resourceType, "Resource type filter", 48);
  return { limit, cursor: decodeCursor(input.cursor), ...(action ? { action } : {}), ...(resourceType ? { resourceType } : {}), ...(actorUserId ? { actorUserId } : {}) };
}

function csvCell(value: unknown) {
  const text = typeof value === "string" ? value : JSON.stringify(value ?? "");
  const hardened = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${hardened.replaceAll("\"", "\"\"")}"`;
}

function mapAudit(row: Awaited<ReturnType<OperationsRepository["listAudit"]>>[number]): AuditEventSummary {
  return { id: row.id, workspaceId: row.workspaceId, action: row.action, resourceType: row.resourceType, ...(row.resourceId ? { resourceId: row.resourceId } : {}), metadata: parseMetadata(row.metadata), createdAt: row.createdAt.toISOString(), ...(row.actorUserId ? { actor: { id: row.actorUserId, name: row.actorName ?? "Workspace member" } } : {}) };
}

function mapNotification(row: Awaited<ReturnType<OperationsRepository["listNotifications"]>>[number]): NotificationSummary {
  return { id: row.id, workspaceId: row.workspaceId, type: row.type, title: row.title, ...(row.body ? { body: row.body } : {}), ...(row.actionPath ? { actionPath: row.actionPath } : {}), metadata: parseMetadata(row.metadata), ...(row.readAt ? { readAt: row.readAt.toISOString() } : {}), createdAt: row.createdAt.toISOString() };
}

function notificationAllowed(preferences: NotificationPreferences, type: string) {
  if (!preferences.inProductEnabled) return false;
  if (type === "execution-failed") return preferences.executionFailureEnabled;
  if (type === "role-updated" || type === "ownership-transferred" || type === "workspace-joined") return preferences.collaborationEnabled;
  return true;
}

export class OperationsService implements OperationsEventWriter {
  constructor(private readonly repository: OperationsRepository = operationsRepository, private readonly stream: NotificationStreamPublisher = notificationStream) {}

  async emit(input: OperationEventInput) {
    if (!SAFE_ACTION.test(input.action) || !SAFE_RESOURCE.test(input.resourceType)) throw new OperationsValidationError(["Operations event action or resource type is invalid"]);
    const metadata = safeMetadata(input.metadata);
    await this.repository.appendAudit({ id: randomUUID(), workspaceId: input.workspaceId, ...(input.actorUserId ? { actorUserId: input.actorUserId } : {}), action: input.action, resourceType: input.resourceType, ...(input.resourceId ? { resourceId: input.resourceId.slice(0, 128) } : {}), metadata: JSON.stringify(metadata) });
    if (input.notification) {
      const requestedUserIds: readonly number[] = input.notification.userIds;
      const userIds = requestedUserIds.filter((id: number, index: number, values: readonly number[]) => Number.isInteger(id) && id > 0 && values.indexOf(id) === index);
      if (userIds.length) {
        const notificationMetadata = safeMetadata(input.notification.metadata);
        const preferenceRows = await this.repository.listNotificationPreferences(input.workspaceId, userIds);
        const preferencesByUser = new Map(preferenceRows.map(row => [row.userId, row]));
        const recipients = userIds.filter(userId => notificationAllowed(preferencesByUser.get(userId) ?? defaultNotificationPreferences, input.notification!.type));
        const createdAt = new Date();
        const notifications = recipients.map(userId => ({ id: randomUUID(), workspaceId: input.workspaceId, userId, type: input.notification!.type.slice(0, 64), title: input.notification!.title.slice(0, 180), ...(input.notification!.body ? { body: input.notification!.body.slice(0, 1000) } : {}), ...(input.notification!.actionPath ? { actionPath: input.notification!.actionPath.slice(0, 512) } : {}), metadata: JSON.stringify(notificationMetadata) }));
        await this.repository.createNotifications(notifications);
        notifications.forEach(notification => this.stream.publish({ workspaceId: notification.workspaceId, userId: notification.userId, notification: { id: notification.id, workspaceId: notification.workspaceId, type: notification.type, title: notification.title, ...(notification.body ? { body: notification.body } : {}), ...(notification.actionPath ? { actionPath: notification.actionPath } : {}), metadata: notificationMetadata, createdAt: createdAt.toISOString() } }));
      }
    }
  }

  async notificationPreferences(workspaceId: string, userId: number): Promise<NotificationPreferences> {
    await this.repository.ensureNotificationPreference({ id: randomUUID(), workspaceId, userId });
    return (await this.repository.getNotificationPreference(workspaceId, userId)) ?? defaultNotificationPreferences;
  }

  async updateNotificationPreferences(workspaceId: string, userId: number, input: unknown): Promise<NotificationPreferences> {
    const value = input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : {};
    const values = Object.fromEntries(Object.entries({ inProductEnabled: value.inProductEnabled, executionFailureEnabled: value.executionFailureEnabled, collaborationEnabled: value.collaborationEnabled }).filter(([, item]) => item !== undefined)) as Record<string, unknown>;
    if (!Object.keys(values).length || Object.values(values).some(item => typeof item !== "boolean")) throw new OperationsValidationError(["Notification preferences must include one or more boolean values"]);
    await this.repository.ensureNotificationPreference({ id: randomUUID(), workspaceId, userId });
    await this.repository.updateNotificationPreference(workspaceId, userId, values as { inProductEnabled?: boolean; executionFailureEnabled?: boolean; collaborationEnabled?: boolean });
    return this.notificationPreferences(workspaceId, userId);
  }

  async listAudit(workspaceId: string, input: Record<string, unknown>) {
    const actorUserId = input.actorUserId === undefined ? undefined : Number(input.actorUserId);
    if (actorUserId !== undefined && (!Number.isInteger(actorUserId) || actorUserId < 1)) throw new OperationsValidationError(["Actor filter is invalid"]);
    const filter: OperationsAuditFilter = { page: page(input), ...(filterText(input.action, "Action filter", 96) ? { action: filterText(input.action, "Action filter", 96) } : {}), ...(filterText(input.resourceType, "Resource type filter", 48) ? { resourceType: filterText(input.resourceType, "Resource type filter", 48) } : {}), ...(actorUserId ? { actorUserId } : {}) };
    const events = await this.repository.listAudit(workspaceId, filter);
    return { events: events.map(mapAudit), page: filter.page };
  }

  async listActivity(workspaceId: string, input: Record<string, unknown>) {
    const pagination = page(input);
    const events = await this.repository.listAudit(workspaceId, { page: pagination });
    return { activity: events.map(mapAudit), page: pagination };
  }

  async history(workspaceId: string, input: Record<string, unknown>): Promise<OperationsCursorPage<AuditEventSummary>> {
    const filter = cursorFilter(input);
    const rows = await this.repository.listAuditCursor(workspaceId, { ...filter, limit: filter.limit + 1 });
    const items = rows.slice(0, filter.limit).map(mapAudit);
    const next = rows.length > filter.limit ? rows[filter.limit - 1] : undefined;
    return { items, ...(next ? { nextCursor: encodeCursor(next) } : {}) };
  }

  async exportHistory(workspaceId: string, input: Record<string, unknown>) {
    const filter = cursorFilter({ ...input, limit: 100 });
    const rows: OperationsRepositoryAuditRow[] = [];
    let cursor = filter.cursor;
    while (rows.length < 10000) {
      const pageRows = await this.repository.listAuditCursor(workspaceId, { ...filter, cursor, limit: Math.min(100, 10000 - rows.length) });
      rows.push(...pageRows);
      const tail = pageRows[pageRows.length - 1];
      if (pageRows.length < 100 || !tail) break;
      cursor = { createdAt: tail.createdAt, id: tail.id };
    }
    const header = ["id", "createdAt", "action", "resourceType", "resourceId", "actor", "metadata"].map(csvCell).join(",");
    const body = rows.map(row => [row.id, row.createdAt.toISOString(), row.action, row.resourceType, row.resourceId ?? "", row.actorName ?? "", parseMetadata(row.metadata)].map(csvCell).join(","));
    return `${[header, ...body].join("\r\n")}\r\n`;
  }

  async listNotifications(workspaceId: string, userId: number, input: Record<string, unknown>) {
    const pagination = page(input);
    const [notifications, unreadCount] = await Promise.all([this.repository.listNotifications(workspaceId, userId, pagination), this.repository.unreadNotificationCount(workspaceId, userId)]);
    return { notifications: notifications.map(mapNotification), unreadCount, page: pagination };
  }

  async markNotificationRead(workspaceId: string, userId: number, notificationId: string) {
    if (!notificationId) throw new OperationsNotFoundError();
    if (!(await this.repository.markNotificationRead(workspaceId, userId, notificationId))) throw new OperationsNotFoundError();
  }

  async markAllNotificationsRead(workspaceId: string, userId: number) { return { updated: await this.repository.markAllNotificationsRead(workspaceId, userId) }; }

  async dismissNotification(workspaceId: string, userId: number, notificationId: string) {
    if (!notificationId || !(await this.repository.dismissNotification(workspaceId, userId, notificationId))) throw new OperationsNotFoundError();
  }

  async onboarding(workspaceId: string, userId: number): Promise<OnboardingState> {
    await this.repository.ensureOnboarding(workspaceId, userId, randomUUID());
    const [state, readiness] = await Promise.all([this.repository.getOnboarding(workspaceId, userId), this.repository.readiness(workspaceId)]);
    if (!readiness) throw new OperationsNotFoundError("Workspace not found");
    const steps = [
      { id: "workspace-configured" as const, label: "Configure the workspace", complete: readiness.workspaceName.trim().length >= 2 && readiness.timezone.trim().length > 0 },
      { id: "workflow-created" as const, label: "Create a workflow", complete: readiness.workflowCount > 0 },
      { id: "execution-run" as const, label: "Run a safe dry-run", complete: readiness.executionCount > 0 },
      { id: "collaborator-added" as const, label: "Add a collaborator", complete: readiness.memberCount > 1 },
    ];
    const isReady = steps.every(step => step.complete);
    if (isReady && !state?.completedAt) await this.repository.setOnboardingCompleted(workspaceId, userId);
    const persisted = isReady && !state?.completedAt ? await this.repository.getOnboarding(workspaceId, userId) : state;
    return { ...(persisted?.dismissedAt ? { dismissedAt: persisted.dismissedAt.toISOString() } : {}), ...(persisted?.completedAt ? { completedAt: persisted.completedAt.toISOString() } : {}), isReady, steps };
  }

  async dismissOnboarding(workspaceId: string, userId: number) {
    await this.repository.ensureOnboarding(workspaceId, userId, randomUUID());
    await this.repository.setOnboardingDismissed(workspaceId, userId);
  }

  async dashboard(workspaceId: string): Promise<OperationsDashboard> {
    // Use the fourteen complete UTC calendar days ending yesterday. This keeps
    // the chart stable throughout the current day and avoids dropping events
    // from the first day of the displayed window at midnight boundaries.
    const start = new Date(); start.setUTCHours(0, 0, 0, 0); start.setUTCDate(start.getUTCDate() - 14);
    const [counts, recent, trendRows] = await Promise.all([this.repository.dashboardCounts(workspaceId), this.repository.listAudit(workspaceId, { page: { limit: 6, offset: 0 } }), this.repository.executionTrendRows(workspaceId, start)]);
    return { workflowCount: counts.workflowCount, memberCount: counts.memberCount, executionCount: counts.executionCount, succeededExecutionCount: counts.succeededExecutionCount, failedExecutionCount: counts.failedExecutionCount, successRate: counts.executionCount ? Math.round((counts.succeededExecutionCount / counts.executionCount) * 100) : null, ...(counts.lastExecutionAt ? { lastExecutionAt: counts.lastExecutionAt.toISOString() } : {}), executionTrend: this.executionTrend(start, trendRows), recentActivity: recent.map(mapAudit) };
  }

  async search(workspaceId: string, input: Record<string, unknown>) {
    const query = typeof input.q === "string" ? input.q.trim() : "";
    if (query.length < 2 || query.length > 100) throw new OperationsValidationError(["Search requires 2 to 100 characters"]);
    const limit = input.limit === undefined ? 12 : Number(input.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 30) throw new OperationsValidationError(["Search limit must be between 1 and 30"]);
    const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
    const rows = await this.repository.search(workspaceId, pattern, limit);
    const results: OperationsSearchResult[] = [
      ...rows.workflows.map(item => ({ type: "workflow" as const, id: item.id, title: item.name, ...(item.description ? { subtitle: item.description.slice(0, 160) } : {}), actionPath: `/workflows/${item.id}`, createdAt: item.updatedAt.toISOString() })),
      ...rows.members.map(item => ({ type: "member" as const, id: item.id, title: item.name || item.email || "Workspace member", subtitle: item.role, actionPath: "/", createdAt: item.createdAt.toISOString() })),
      ...rows.activity.map(item => ({ type: "activity" as const, id: item.id, title: item.action.replaceAll(".", " "), subtitle: item.resourceType, actionPath: "/", createdAt: item.createdAt.toISOString() })),
    ].sort((left, right) => right.createdAt.localeCompare(left.createdAt)).slice(0, limit);
    return { results, query };
  }

  private executionTrend(start: Date, rows: Awaited<ReturnType<OperationsRepository["executionTrendRows"]>>): ExecutionTrendPoint[] {
    const format = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
    const values = Array.from({ length: 14 }, (_, index) => { const date = new Date(start); date.setUTCDate(start.getUTCDate() + index); const key = date.toISOString().slice(0, 10); return { date: key, label: format.format(date), total: 0, succeeded: 0, failed: 0, active: 0, durations: [] as number[] }; });
    const byDate = new Map(values.map(item => [item.date, item]));
    rows.forEach(row => { const key = (row.completedAt ?? row.createdAt).toISOString().slice(0, 10); const bucket = byDate.get(key); if (!bucket) return; bucket.total += 1; if (row.status === "succeeded") bucket.succeeded += 1; if (row.status === "failed") bucket.failed += 1; if (row.status === "queued" || row.status === "running") bucket.active += 1; if (row.startedAt && row.completedAt) { const duration = row.completedAt.getTime() - row.startedAt.getTime(); if (duration >= 0) bucket.durations.push(duration); } });
    return values.map(({ durations, ...value }) => ({ ...value, averageDurationMs: durations.length ? Math.round(durations.reduce((sum, duration) => sum + duration, 0) / durations.length) : null }));
  }
}
