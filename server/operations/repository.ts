import { and, desc, eq, gte, inArray, isNull, like, lt, or } from "drizzle-orm";
import { executions, userNotificationPreferences, userNotifications, users, workspaceAuditEvents, workspaceMembers, workspaceOnboarding, workspaces, workflows } from "../../drizzle/schema";
import { getDb } from "../db";
import { OperationsStorageUnavailableError } from "./errors";
import type { OperationsAuditFilter, OperationsCursor, OperationsDashboardCounts, OperationsExecutionTrendRow, OperationsReadiness, OperationsRepositoryAuditRow, OperationsRepositoryNotificationRow, OperationsSearchRows } from "./types";
import { memoryOperationsRepository } from "./memoryRepository";

async function database() {
  const db = await getDb();
  if (!db) throw new OperationsStorageUnavailableError();
  return db;
}

function numeric(value: unknown) { return Number(value ?? 0); }

export interface OperationsRepository {
  appendAudit(input: { id: string; workspaceId: string; actorUserId?: number; action: string; resourceType: string; resourceId?: string; metadata: string }): Promise<void>;
  listAudit(workspaceId: string, filter: OperationsAuditFilter): Promise<OperationsRepositoryAuditRow[]>;
  listAuditCursor(workspaceId: string, filter: { limit: number; cursor?: OperationsCursor; action?: string; resourceType?: string; actorUserId?: number }): Promise<OperationsRepositoryAuditRow[]>;
  createNotifications(input: readonly { id: string; workspaceId: string; userId: number; type: string; title: string; body?: string; actionPath?: string; metadata: string }[]): Promise<void>;
  listNotifications(workspaceId: string, userId: number, page: { limit: number; offset: number }): Promise<OperationsRepositoryNotificationRow[]>;
  unreadNotificationCount(workspaceId: string, userId: number): Promise<number>;
  markNotificationRead(workspaceId: string, userId: number, notificationId: string): Promise<boolean>;
  markAllNotificationsRead(workspaceId: string, userId: number): Promise<number>;
  dismissNotification(workspaceId: string, userId: number, notificationId: string): Promise<boolean>;
  getNotificationPreference(workspaceId: string, userId: number): Promise<{ inProductEnabled: boolean; executionFailureEnabled: boolean; collaborationEnabled: boolean } | undefined>;
  listNotificationPreferences(workspaceId: string, userIds: readonly number[]): Promise<readonly { userId: number; inProductEnabled: boolean; executionFailureEnabled: boolean; collaborationEnabled: boolean }[]>;
  ensureNotificationPreference(input: { id: string; workspaceId: string; userId: number }): Promise<void>;
  updateNotificationPreference(workspaceId: string, userId: number, input: { inProductEnabled?: boolean; executionFailureEnabled?: boolean; collaborationEnabled?: boolean }): Promise<void>;
  getOnboarding(workspaceId: string, userId: number): Promise<{ dismissedAt: Date | null; completedAt: Date | null } | undefined>;
  ensureOnboarding(workspaceId: string, userId: number, id: string): Promise<void>;
  setOnboardingDismissed(workspaceId: string, userId: number): Promise<void>;
  setOnboardingCompleted(workspaceId: string, userId: number): Promise<void>;
  readiness(workspaceId: string): Promise<OperationsReadiness | undefined>;
  dashboardCounts(workspaceId: string): Promise<OperationsDashboardCounts>;
  executionTrendRows(workspaceId: string, since: Date): Promise<OperationsExecutionTrendRow[]>;
  search(workspaceId: string, pattern: string, limit: number): Promise<OperationsSearchRows>;
}

const databaseOperationsRepository: OperationsRepository = {
  async appendAudit(input) {
    const db = await database();
    await db.insert(workspaceAuditEvents).values({ ...input, actorUserId: input.actorUserId ?? null, resourceId: input.resourceId ?? null, createdAt: new Date() });
  },
  async listAudit(workspaceId, filter) {
    const db = await database();
    const conditions = [eq(workspaceAuditEvents.workspaceId, workspaceId)];
    if (filter.action) conditions.push(eq(workspaceAuditEvents.action, filter.action));
    if (filter.resourceType) conditions.push(eq(workspaceAuditEvents.resourceType, filter.resourceType));
    if (filter.actorUserId) conditions.push(eq(workspaceAuditEvents.actorUserId, filter.actorUserId));
    const rows = await db.select({ id: workspaceAuditEvents.id, workspaceId: workspaceAuditEvents.workspaceId, actorUserId: workspaceAuditEvents.actorUserId, actorName: users.name, action: workspaceAuditEvents.action, resourceType: workspaceAuditEvents.resourceType, resourceId: workspaceAuditEvents.resourceId, metadata: workspaceAuditEvents.metadata, createdAt: workspaceAuditEvents.createdAt }).from(workspaceAuditEvents).leftJoin(users, eq(workspaceAuditEvents.actorUserId, users.id)).where(and(...conditions)).orderBy(desc(workspaceAuditEvents.createdAt), desc(workspaceAuditEvents.id)).limit(filter.page.limit).offset(filter.page.offset);
    return rows;
  },
  async listAuditCursor(workspaceId, filter) {
    const db = await database();
    const conditions = [eq(workspaceAuditEvents.workspaceId, workspaceId)];
    if (filter.action) conditions.push(eq(workspaceAuditEvents.action, filter.action));
    if (filter.resourceType) conditions.push(eq(workspaceAuditEvents.resourceType, filter.resourceType));
    if (filter.actorUserId) conditions.push(eq(workspaceAuditEvents.actorUserId, filter.actorUserId));
    if (filter.cursor) conditions.push(or(lt(workspaceAuditEvents.createdAt, filter.cursor.createdAt), and(eq(workspaceAuditEvents.createdAt, filter.cursor.createdAt), lt(workspaceAuditEvents.id, filter.cursor.id)))!);
    return db.select({ id: workspaceAuditEvents.id, workspaceId: workspaceAuditEvents.workspaceId, actorUserId: workspaceAuditEvents.actorUserId, actorName: users.name, action: workspaceAuditEvents.action, resourceType: workspaceAuditEvents.resourceType, resourceId: workspaceAuditEvents.resourceId, metadata: workspaceAuditEvents.metadata, createdAt: workspaceAuditEvents.createdAt }).from(workspaceAuditEvents).leftJoin(users, eq(workspaceAuditEvents.actorUserId, users.id)).where(and(...conditions)).orderBy(desc(workspaceAuditEvents.createdAt), desc(workspaceAuditEvents.id)).limit(filter.limit);
  },
  async createNotifications(input) {
    if (!input.length) return;
    const db = await database();
    await db.insert(userNotifications).values(input.map(item => ({ ...item, body: item.body ?? null, actionPath: item.actionPath ?? null, createdAt: new Date() })));
  },
  async listNotifications(workspaceId, userId, page) {
    const db = await database();
    return db.select().from(userNotifications).where(and(eq(userNotifications.workspaceId, workspaceId), eq(userNotifications.userId, userId))).orderBy(desc(userNotifications.createdAt), desc(userNotifications.id)).limit(page.limit).offset(page.offset);
  },
  async unreadNotificationCount(workspaceId, userId) {
    const db = await database();
    const rows = await db.select({ id: userNotifications.id }).from(userNotifications).where(and(eq(userNotifications.workspaceId, workspaceId), eq(userNotifications.userId, userId), isNull(userNotifications.readAt)));
    return rows.length;
  },
  async markNotificationRead(workspaceId, userId, notificationId) {
    const db = await database();
    const result = await db.update(userNotifications).set({ readAt: new Date() }).where(and(eq(userNotifications.id, notificationId), eq(userNotifications.workspaceId, workspaceId), eq(userNotifications.userId, userId)));
    return numeric(result[0]?.affectedRows) > 0;
  },
  async markAllNotificationsRead(workspaceId, userId) {
    const db = await database();
    const result = await db.update(userNotifications).set({ readAt: new Date() }).where(and(eq(userNotifications.workspaceId, workspaceId), eq(userNotifications.userId, userId), isNull(userNotifications.readAt)));
    return numeric(result[0]?.affectedRows);
  },
  async dismissNotification(workspaceId, userId, notificationId) {
    const db = await database();
    const result = await db.delete(userNotifications).where(and(eq(userNotifications.id, notificationId), eq(userNotifications.workspaceId, workspaceId), eq(userNotifications.userId, userId)));
    return numeric(result[0]?.affectedRows) > 0;
  },
  async getNotificationPreference(workspaceId, userId) {
    const db = await database();
    const [row] = await db.select({ inProductEnabled: userNotificationPreferences.inProductEnabled, executionFailureEnabled: userNotificationPreferences.executionFailureEnabled, collaborationEnabled: userNotificationPreferences.collaborationEnabled }).from(userNotificationPreferences).where(and(eq(userNotificationPreferences.workspaceId, workspaceId), eq(userNotificationPreferences.userId, userId))).limit(1);
    return row;
  },
  async listNotificationPreferences(workspaceId, userIds) {
    if (!userIds.length) return [];
    const db = await database();
    return db.select({ userId: userNotificationPreferences.userId, inProductEnabled: userNotificationPreferences.inProductEnabled, executionFailureEnabled: userNotificationPreferences.executionFailureEnabled, collaborationEnabled: userNotificationPreferences.collaborationEnabled }).from(userNotificationPreferences).where(and(eq(userNotificationPreferences.workspaceId, workspaceId), inArray(userNotificationPreferences.userId, [...userIds])));
  },
  async ensureNotificationPreference(input) {
    const db = await database();
    await db.insert(userNotificationPreferences).values({ ...input, createdAt: new Date(), updatedAt: new Date() }).onDuplicateKeyUpdate({ set: { updatedAt: new Date() } });
  },
  async updateNotificationPreference(workspaceId, userId, input) {
    const db = await database();
    await db.update(userNotificationPreferences).set({ ...input, updatedAt: new Date() }).where(and(eq(userNotificationPreferences.workspaceId, workspaceId), eq(userNotificationPreferences.userId, userId)));
  },
  async getOnboarding(workspaceId, userId) {
    const db = await database();
    const [row] = await db.select({ dismissedAt: workspaceOnboarding.dismissedAt, completedAt: workspaceOnboarding.completedAt }).from(workspaceOnboarding).where(and(eq(workspaceOnboarding.workspaceId, workspaceId), eq(workspaceOnboarding.userId, userId))).limit(1);
    return row;
  },
  async ensureOnboarding(workspaceId, userId, id) {
    const db = await database();
    await db.insert(workspaceOnboarding).values({ id, workspaceId, userId, createdAt: new Date(), updatedAt: new Date() }).onDuplicateKeyUpdate({ set: { updatedAt: new Date() } });
  },
  async setOnboardingDismissed(workspaceId, userId) {
    const db = await database();
    await db.update(workspaceOnboarding).set({ dismissedAt: new Date(), updatedAt: new Date() }).where(and(eq(workspaceOnboarding.workspaceId, workspaceId), eq(workspaceOnboarding.userId, userId)));
  },
  async setOnboardingCompleted(workspaceId, userId) {
    const db = await database();
    await db.update(workspaceOnboarding).set({ completedAt: new Date(), updatedAt: new Date() }).where(and(eq(workspaceOnboarding.workspaceId, workspaceId), eq(workspaceOnboarding.userId, userId), isNull(workspaceOnboarding.completedAt)));
  },
  async readiness(workspaceId) {
    const db = await database();
    const [workspace] = await db.select({ name: workspaces.name, timezone: workspaces.timezone }).from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1);
    if (!workspace) return undefined;
    const [workflowRows, memberRows, executionRows] = await Promise.all([
      db.select({ id: workflows.id }).from(workflows).where(eq(workflows.workspaceId, workspaceId)),
      db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspaceId)),
      db.select({ id: executions.id }).from(executions).innerJoin(workflows, eq(executions.workflowId, workflows.id)).where(eq(workflows.workspaceId, workspaceId)),
    ]);
    return { workspaceName: workspace.name, timezone: workspace.timezone, workflowCount: workflowRows.length, memberCount: memberRows.length, executionCount: executionRows.length };
  },
  async dashboardCounts(workspaceId) {
    const db = await database();
    const [workflowRows, memberRows, executionRows] = await Promise.all([
      db.select({ id: workflows.id }).from(workflows).where(eq(workflows.workspaceId, workspaceId)),
      db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspaceId)),
      db.select({ status: executions.status, completedAt: executions.completedAt }).from(executions).innerJoin(workflows, eq(executions.workflowId, workflows.id)).where(eq(workflows.workspaceId, workspaceId)),
    ]);
    const completed = executionRows.map(row => row.completedAt).filter((value): value is Date => value instanceof Date);
    return { workflowCount: workflowRows.length, memberCount: memberRows.length, executionCount: executionRows.length, succeededExecutionCount: executionRows.filter(row => row.status === "succeeded").length, failedExecutionCount: executionRows.filter(row => row.status === "failed").length, lastExecutionAt: completed.sort((left, right) => right.getTime() - left.getTime())[0] ?? null };
  },
  async executionTrendRows(workspaceId, since) {
    const db = await database();
    return db.select({ status: executions.status, createdAt: executions.createdAt, startedAt: executions.startedAt, completedAt: executions.completedAt }).from(executions).innerJoin(workflows, eq(executions.workflowId, workflows.id)).where(and(eq(workflows.workspaceId, workspaceId), gte(executions.createdAt, since)));
  },
  async search(workspaceId, pattern, limit) {
    const db = await database();
    const [workflowRows, memberRows, activityRows] = await Promise.all([
      db.select({ id: workflows.id, name: workflows.name, description: workflows.description, updatedAt: workflows.updatedAt }).from(workflows).where(and(eq(workflows.workspaceId, workspaceId), or(like(workflows.name, pattern), like(workflows.description, pattern)))).orderBy(desc(workflows.updatedAt)).limit(limit),
      db.select({ id: workspaceMembers.id, name: users.name, email: users.email, role: workspaceMembers.role, createdAt: workspaceMembers.createdAt }).from(workspaceMembers).innerJoin(users, eq(workspaceMembers.userId, users.id)).where(and(eq(workspaceMembers.workspaceId, workspaceId), or(like(users.name, pattern), like(users.email, pattern)))).orderBy(desc(workspaceMembers.createdAt)).limit(limit),
      db.select({ id: workspaceAuditEvents.id, workspaceId: workspaceAuditEvents.workspaceId, actorUserId: workspaceAuditEvents.actorUserId, actorName: users.name, action: workspaceAuditEvents.action, resourceType: workspaceAuditEvents.resourceType, resourceId: workspaceAuditEvents.resourceId, metadata: workspaceAuditEvents.metadata, createdAt: workspaceAuditEvents.createdAt }).from(workspaceAuditEvents).leftJoin(users, eq(workspaceAuditEvents.actorUserId, users.id)).where(and(eq(workspaceAuditEvents.workspaceId, workspaceId), or(like(workspaceAuditEvents.action, pattern), like(workspaceAuditEvents.resourceType, pattern), like(users.name, pattern)))).orderBy(desc(workspaceAuditEvents.createdAt)).limit(limit),
    ]);
    return { workflows: workflowRows, members: memberRows, activity: activityRows };
  },
};

export const operationsRepository: OperationsRepository = process.env.NODE_ENV !== "production" && !process.env.DATABASE_URL ? memoryOperationsRepository : databaseOperationsRepository;
