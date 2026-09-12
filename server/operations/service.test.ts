import { afterEach, describe, expect, it, vi } from "vitest";
import type { OperationsRepository } from "./repository";
import { OperationsService } from "./service";
import type { OperationsExecutionTrendRow, OperationsRepositoryAuditRow, OperationsRepositoryNotificationRow } from "./types";

const workspaceId = "workshop-a";
const base = new Date("2026-08-25T12:00:00.000Z");

function memoryRepository(): OperationsRepository & { audits: OperationsRepositoryAuditRow[]; notifications: OperationsRepositoryNotificationRow[]; trendRows: OperationsExecutionTrendRow[]; readinessValue: { workspaceName: string; timezone: string; workflowCount: number; executionCount: number; memberCount: number } } {
  const audits: OperationsRepositoryAuditRow[] = [];
  const notifications: OperationsRepositoryNotificationRow[] = [];
  const trendRows: OperationsExecutionTrendRow[] = [];
  const onboarding = new Map<string, { dismissedAt: Date | null; completedAt: Date | null }>();
  const preferences = new Map<string, { inProductEnabled: boolean; executionFailureEnabled: boolean; collaborationEnabled: boolean }>();
  const readinessValue = { workspaceName: "Test Workshop", timezone: "UTC", workflowCount: 0, executionCount: 0, memberCount: 1 };
  const key = (space: string, user: number) => `${space}:${user}`;
  return {
    audits,
    notifications,
    trendRows,
    readinessValue,
    appendAudit: async input => { audits.push({ ...input, actorUserId: input.actorUserId ?? null, actorName: input.actorUserId ? "Morgan" : null, resourceId: input.resourceId ?? null, createdAt: new Date(base.getTime() + audits.length * 1000) }); },
    listAudit: async (space, filter) => audits.filter(item => item.workspaceId === space && (!filter.action || item.action === filter.action) && (!filter.resourceType || item.resourceType === filter.resourceType) && (!filter.actorUserId || item.actorUserId === filter.actorUserId)).sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime()).slice(filter.page.offset, filter.page.offset + filter.page.limit),
    listAuditCursor: async (space, filter) => audits.filter(item => item.workspaceId === space && (!filter.action || item.action === filter.action) && (!filter.resourceType || item.resourceType === filter.resourceType) && (!filter.actorUserId || item.actorUserId === filter.actorUserId) && (!filter.cursor || item.createdAt < filter.cursor.createdAt || (item.createdAt.getTime() === filter.cursor.createdAt.getTime() && item.id < filter.cursor.id))).sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime() || right.id.localeCompare(left.id)).slice(0, filter.limit),
    createNotifications: async input => { notifications.push(...input.map((item, index) => ({ ...item, body: item.body ?? null, actionPath: item.actionPath ?? null, readAt: null, createdAt: new Date(base.getTime() + index * 1000) }))); },
    listNotifications: async (space, user, page) => notifications.filter(item => item.workspaceId === space && item.userId === user).slice(page.offset, page.offset + page.limit),
    unreadNotificationCount: async (space, user) => notifications.filter(item => item.workspaceId === space && item.userId === user && !item.readAt).length,
    markNotificationRead: async (space, user, id) => { const item = notifications.find(entry => entry.workspaceId === space && entry.userId === user && entry.id === id); if (!item) return false; (item as { readAt: Date | null }).readAt = new Date(base); return true; },
    markAllNotificationsRead: async (space, user) => { const values = notifications.filter(item => item.workspaceId === space && item.userId === user && !item.readAt); values.forEach(item => { (item as { readAt: Date | null }).readAt = new Date(base); }); return values.length; },
    dismissNotification: async (space, user, id) => { const index = notifications.findIndex(item => item.workspaceId === space && item.userId === user && item.id === id); if (index < 0) return false; notifications.splice(index, 1); return true; },
    getNotificationPreference: async (space, user) => preferences.get(key(space, user)),
    listNotificationPreferences: async (space, userIds) => userIds.map(userId => ({ userId, ...preferences.get(key(space, userId))! })).filter((item): item is { userId: number; inProductEnabled: boolean; executionFailureEnabled: boolean; collaborationEnabled: boolean } => Boolean(item.inProductEnabled !== undefined)),
    ensureNotificationPreference: async (input) => { if (!preferences.has(key(input.workspaceId, input.userId))) preferences.set(key(input.workspaceId, input.userId), { inProductEnabled: true, executionFailureEnabled: true, collaborationEnabled: true }); },
    updateNotificationPreference: async (space, user, input) => { preferences.set(key(space, user), { ...(preferences.get(key(space, user)) ?? { inProductEnabled: true, executionFailureEnabled: true, collaborationEnabled: true }), ...input }); },
    getOnboarding: async (space, user) => onboarding.get(key(space, user)),
    ensureOnboarding: async (space, user) => { if (!onboarding.has(key(space, user))) onboarding.set(key(space, user), { dismissedAt: null, completedAt: null }); },
    setOnboardingDismissed: async (space, user) => { const state = onboarding.get(key(space, user)); if (state) state.dismissedAt = new Date(base); },
    setOnboardingCompleted: async (space, user) => { const state = onboarding.get(key(space, user)); if (state && !state.completedAt) state.completedAt = new Date(base); },
    readiness: async space => space === workspaceId ? readinessValue : undefined,
    dashboardCounts: async () => ({ workflowCount: readinessValue.workflowCount, memberCount: readinessValue.memberCount, executionCount: readinessValue.executionCount, succeededExecutionCount: Math.min(readinessValue.executionCount, 2), failedExecutionCount: Math.max(0, readinessValue.executionCount - 2), lastExecutionAt: readinessValue.executionCount ? base : null }),
    executionTrendRows: async (space, since) => space === workspaceId ? trendRows.filter(row => row.createdAt >= since) : [],
    search: async space => ({ workflows: space === workspaceId ? [{ id: "workflow-a", name: "Customer onboarding", description: "Real workflow", updatedAt: base }] : [], members: space === workspaceId ? [{ id: "member-a", name: "Morgan", email: "morgan@example.test", role: "editor" as const, createdAt: base }] : [], activity: audits.filter(item => item.workspaceId === space) }),
  };
}

describe("Phase 4B operations service", () => {
  afterEach(() => vi.useRealTimers());

  it("appends safe real events, orders audit rows, and never exposes sensitive metadata", async () => {
    const repository = memoryRepository();
    const service = new OperationsService(repository);
    await service.emit({ workspaceId, actorUserId: 7, action: "workflow.created", resourceType: "workflow", resourceId: "workflow-a", metadata: { name: "Customer onboarding", password: "never-store", sessionToken: "never-store" } });
    await service.emit({ workspaceId, actorUserId: 8, action: "execution.completed", resourceType: "execution", resourceId: "execution-a" });

    const activity = await service.listActivity(workspaceId, { limit: "1", offset: "0" });
    const audit = await service.listAudit(workspaceId, { action: "workflow.created", limit: "10" });
    expect(activity.activity).toHaveLength(1);
    expect(activity.activity[0]?.action).toBe("execution.completed");
    expect(audit.events[0]).toMatchObject({ action: "workflow.created", metadata: { name: "Customer onboarding" } });
    expect(audit.events[0]?.metadata).not.toHaveProperty("password");
    expect(audit.events[0]?.metadata).not.toHaveProperty("sessionToken");
  });

  it("isolates notifications by workspace and user while supporting read and dismiss transitions", async () => {
    const repository = memoryRepository();
    const service = new OperationsService(repository);
    await service.emit({ workspaceId, action: "execution.failed", resourceType: "execution", resourceId: "execution-a", notification: { userIds: [1, 2], type: "execution-failed", title: "Needs attention" } });
    const firstUser = await service.listNotifications(workspaceId, 1, {});
    expect(firstUser).toMatchObject({ unreadCount: 1 });
    const firstId = firstUser.notifications[0]!.id;
    await service.markNotificationRead(workspaceId, 1, firstId);
    expect((await service.listNotifications(workspaceId, 1, {})).unreadCount).toBe(0);
    await expect(service.dismissNotification(workspaceId, 2, firstId)).rejects.toMatchObject({ name: "OperationsNotFoundError" });
    await service.dismissNotification(workspaceId, 1, firstId);
    expect((await service.listNotifications(workspaceId, 1, {})).notifications).toHaveLength(0);
  });

  it("derives search, onboarding, and dashboard summaries from workspace-scoped facts", async () => {
    const repository = memoryRepository();
    repository.readinessValue.workflowCount = 1;
    repository.readinessValue.executionCount = 3;
    repository.readinessValue.memberCount = 2;
    const service = new OperationsService(repository);
    await service.emit({ workspaceId, action: "workflow.created", resourceType: "workflow", resourceId: "workflow-a" });

    const search = await service.search(workspaceId, { q: "on", limit: "12" });
    const onboarding = await service.onboarding(workspaceId, 1);
    const dashboard = await service.dashboard(workspaceId);
    expect(search.results.map(result => result.type)).toEqual(expect.arrayContaining(["workflow", "member", "activity"]));
    expect(onboarding).toMatchObject({ isReady: true, completedAt: base.toISOString() });
    expect(onboarding.steps.every(step => step.complete)).toBe(true);
    expect(dashboard).toMatchObject({ workflowCount: 1, memberCount: 2, executionCount: 3, succeededExecutionCount: 2, failedExecutionCount: 1, successRate: 67 });
    await service.dismissOnboarding(workspaceId, 1);
    expect((await service.onboarding(workspaceId, 1)).dismissedAt).toBe(base.toISOString());
  });

  it("persists notification delivery preferences and suppresses only the opted-out real event category", async () => {
    const repository = memoryRepository();
    const service = new OperationsService(repository);
    expect(await service.notificationPreferences(workspaceId, 1)).toEqual({ inProductEnabled: true, executionFailureEnabled: true, collaborationEnabled: true });
    expect(await service.updateNotificationPreferences(workspaceId, 1, { executionFailureEnabled: false })).toMatchObject({ executionFailureEnabled: false });
    await service.emit({ workspaceId, action: "execution.failed", resourceType: "execution", notification: { userIds: [1, 2], type: "execution-failed", title: "Failure" } });
    await service.emit({ workspaceId, action: "invitation.accepted", resourceType: "workspace", notification: { userIds: [1], type: "workspace-joined", title: "Joined" } });
    expect(repository.notifications.filter(item => item.userId === 1).map(item => item.type)).toEqual(["workspace-joined"]);
    expect(repository.notifications.filter(item => item.userId === 2).map(item => item.type)).toEqual(["execution-failed"]);
  });

  it("publishes only preference-allowed notification records to the active user stream", async () => {
    const repository = memoryRepository();
    const published: unknown[] = [];
    const service = new OperationsService(repository, { publish: event => { published.push(event); } });
    await service.updateNotificationPreferences(workspaceId, 1, { inProductEnabled: false });
    await service.emit({ workspaceId, action: "execution.failed", resourceType: "execution", notification: { userIds: [1, 2], type: "execution-failed", title: "Failure" } });
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({ workspaceId, userId: 2, notification: { type: "execution-failed" } });
  });

  it("returns stable cursor pages, exports safe tenant-only rows, and derives fourteen-day execution trends", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-30T12:00:00.000Z"));
    const repository = memoryRepository();
    repository.trendRows.push({ status: "succeeded", createdAt: base, startedAt: new Date(base.getTime() - 200), completedAt: base }, { status: "failed", createdAt: new Date(base.getTime() + 1000), startedAt: new Date(base.getTime() - 100), completedAt: new Date(base.getTime() + 1000) });
    const service = new OperationsService(repository);
    await service.emit({ workspaceId, action: "workflow.created", resourceType: "workflow", resourceId: "first" });
    await service.emit({ workspaceId, action: "workflow.updated", resourceType: "workflow", resourceId: "second" });
    await service.emit({ workspaceId: "other-workspace", action: "workflow.created", resourceType: "workflow", resourceId: "foreign" });
    (repository.audits[0] as { actorName: string | null }).actorName = "=formula";
    const firstPage = await service.history(workspaceId, { limit: "1" });
    const secondPage = await service.history(workspaceId, { limit: "1", cursor: firstPage.nextCursor });
    const csv = await service.exportHistory(workspaceId, {});
    const dashboard = await service.dashboard(workspaceId);
    expect(firstPage.items).toHaveLength(1); expect(firstPage.nextCursor).toBeTruthy(); expect(secondPage.items[0]?.id).not.toBe(firstPage.items[0]?.id);
    expect(csv).toContain("'="); expect(csv).not.toContain("foreign");
    expect(dashboard.executionTrend).toHaveLength(14); expect(dashboard.executionTrend.reduce((sum, point) => sum + point.succeeded, 0)).toBe(1); expect(dashboard.executionTrend.reduce((sum, point) => sum + point.failed, 0)).toBe(1);
  });
});
