import type { OperationsRepository } from "./repository";
import type { OperationsRepositoryAuditRow, OperationsRepositoryNotificationRow } from "./types";
import { workflowRepository } from "../workflows/repository";

const audit = new Map<string, OperationsRepositoryAuditRow[]>();
const notifications = new Map<string, OperationsRepositoryNotificationRow>();
const preferences = new Map<string, { inProductEnabled: boolean; executionFailureEnabled: boolean; collaborationEnabled: boolean }>();
const onboarding = new Map<string, { dismissedAt: Date | null; completedAt: Date | null }>();
const localOnly = () => process.env.NODE_ENV !== "production" && !process.env.DATABASE_URL;

function rows(workspaceId: string) { return [...(audit.get(workspaceId) ?? [])].sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime() || right.id.localeCompare(left.id)); }
function preferenceKey(workspaceId: string, userId: number) { return `${workspaceId}:${userId}`; }

export const memoryOperationsRepository: OperationsRepository = {
  async appendAudit(input) { const value = { id: input.id, workspaceId: input.workspaceId, actorUserId: input.actorUserId ?? null, actorName: null, action: input.action, resourceType: input.resourceType, resourceId: input.resourceId ?? null, metadata: input.metadata, createdAt: new Date() }; audit.set(input.workspaceId, [...(audit.get(input.workspaceId) ?? []), value]); },
  async listAudit(workspaceId, filter) { return rows(workspaceId).filter(row => (!filter.action || row.action === filter.action) && (!filter.resourceType || row.resourceType === filter.resourceType) && (!filter.actorUserId || row.actorUserId === filter.actorUserId)).slice(filter.page.offset, filter.page.offset + filter.page.limit); },
  async listAuditCursor(workspaceId, filter) { return rows(workspaceId).filter(row => (!filter.action || row.action === filter.action) && (!filter.resourceType || row.resourceType === filter.resourceType) && (!filter.actorUserId || row.actorUserId === filter.actorUserId) && (!filter.cursor || row.createdAt < filter.cursor.createdAt || (row.createdAt.getTime() === filter.cursor.createdAt.getTime() && row.id < filter.cursor.id))).slice(0, filter.limit); },
  async createNotifications(input) { input.forEach(item => notifications.set(item.id, { id: item.id, workspaceId: item.workspaceId, userId: item.userId, type: item.type, title: item.title, body: item.body ?? null, actionPath: item.actionPath ?? null, metadata: item.metadata, readAt: null, createdAt: new Date() })); },
  async listNotifications(workspaceId, userId, page) { return Array.from(notifications.values()).filter(item => item.workspaceId === workspaceId && item.userId === userId).sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime()).slice(page.offset, page.offset + page.limit); },
  async unreadNotificationCount(workspaceId, userId) { return Array.from(notifications.values()).filter(item => item.workspaceId === workspaceId && item.userId === userId && !item.readAt).length; },
  async markNotificationRead(workspaceId, userId, notificationId) { const item = notifications.get(notificationId); if (!item || item.workspaceId !== workspaceId || item.userId !== userId) return false; notifications.set(notificationId, { ...item, readAt: new Date() }); return true; },
  async markAllNotificationsRead(workspaceId, userId) { let count = 0; for (const [id, item] of Array.from(notifications.entries())) if (item.workspaceId === workspaceId && item.userId === userId && !item.readAt) { notifications.set(id, { ...item, readAt: new Date() }); count += 1; } return count; },
  async dismissNotification(workspaceId, userId, notificationId) { const item = notifications.get(notificationId); return Boolean(item?.workspaceId === workspaceId && item.userId === userId && notifications.delete(notificationId)); },
  async getNotificationPreference(workspaceId, userId) { return preferences.get(preferenceKey(workspaceId, userId)); },
  async listNotificationPreferences(workspaceId, userIds) { return userIds.flatMap(userId => { const value = preferences.get(preferenceKey(workspaceId, userId)); return value ? [{ userId, ...value }] : []; }); },
  async ensureNotificationPreference(input) { const key = preferenceKey(input.workspaceId, input.userId); if (!preferences.has(key)) preferences.set(key, { inProductEnabled: true, executionFailureEnabled: true, collaborationEnabled: true }); },
  async updateNotificationPreference(workspaceId, userId, input) { const key = preferenceKey(workspaceId, userId); preferences.set(key, { inProductEnabled: true, executionFailureEnabled: true, collaborationEnabled: true, ...preferences.get(key), ...input }); },
  async getOnboarding(workspaceId, userId) { return onboarding.get(preferenceKey(workspaceId, userId)); },
  async ensureOnboarding(workspaceId, userId) { const key = preferenceKey(workspaceId, userId); if (!onboarding.has(key)) onboarding.set(key, { dismissedAt: null, completedAt: null }); },
  async setOnboardingDismissed(workspaceId, userId) { const key = preferenceKey(workspaceId, userId); onboarding.set(key, { ...(onboarding.get(key) ?? { completedAt: null }), dismissedAt: new Date() }); },
  async setOnboardingCompleted(workspaceId, userId) { const key = preferenceKey(workspaceId, userId); onboarding.set(key, { ...(onboarding.get(key) ?? { dismissedAt: null }), completedAt: new Date() }); },
  async readiness(workspaceId) { if (!localOnly()) return undefined; const workflows = await workflowRepository.list(workspaceId); return { workspaceName: "Local workspace", timezone: "UTC", workflowCount: workflows.length, executionCount: 0, memberCount: 1 }; },
  async dashboardCounts(workspaceId) { const workflows = await workflowRepository.list(workspaceId); return { workflowCount: workflows.length, memberCount: 1, executionCount: 0, succeededExecutionCount: 0, failedExecutionCount: 0, lastExecutionAt: null }; },
  async executionTrendRows() { return []; },
  async search(workspaceId, pattern, limit) { const term = pattern.slice(1, -1).toLowerCase(); const workflows = await workflowRepository.list(workspaceId); return { workflows: workflows.filter(item => `${item.name} ${item.description ?? ""}`.toLowerCase().includes(term)).slice(0, limit).map(item => ({ id: item.id, name: item.name, description: item.description ?? null, updatedAt: new Date(item.updatedAt) })), members: [], activity: rows(workspaceId).filter(row => `${row.action} ${row.resourceType}`.toLowerCase().includes(term)).slice(0, limit) }; },
};
