import type { WorkspaceRole } from "../identity/types";

export type OperationMetadata = Readonly<Record<string, string | number | boolean | null>>;
export type OperationsPage = Readonly<{ limit: number; offset: number }>;

export type AuditEventSummary = Readonly<{
  id: string;
  workspaceId: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  metadata: OperationMetadata;
  createdAt: string;
  actor?: Readonly<{ id: number; name: string }>;
}>;

export type NotificationSummary = Readonly<{
  id: string;
  workspaceId: string;
  type: string;
  title: string;
  body?: string;
  actionPath?: string;
  metadata: OperationMetadata;
  readAt?: string;
  createdAt: string;
}>;

export type NotificationPreferences = Readonly<{
  inProductEnabled: boolean;
  executionFailureEnabled: boolean;
  collaborationEnabled: boolean;
}>;

export type NotificationStreamEvent = Readonly<{
  workspaceId: string;
  userId: number;
  notification: NotificationSummary;
}>;

export type OperationsSearchResult = Readonly<{
  type: "workflow" | "member" | "activity";
  id: string;
  title: string;
  subtitle?: string;
  actionPath?: string;
  createdAt: string;
}>;

export type OnboardingState = Readonly<{
  dismissedAt?: string;
  completedAt?: string;
  isReady: boolean;
  steps: readonly Readonly<{ id: "workspace-configured" | "workflow-created" | "execution-run" | "collaborator-added"; label: string; complete: boolean }>[];
}>;

export type OperationsDashboard = Readonly<{
  workflowCount: number;
  memberCount: number;
  executionCount: number;
  succeededExecutionCount: number;
  failedExecutionCount: number;
  successRate: number | null;
  lastExecutionAt?: string;
  executionTrend: readonly ExecutionTrendPoint[];
  recentActivity: readonly AuditEventSummary[];
}>;

export type ExecutionTrendPoint = Readonly<{
  date: string;
  label: string;
  total: number;
  succeeded: number;
  failed: number;
  active: number;
  averageDurationMs: number | null;
}>;

export type OperationsCursor = Readonly<{ createdAt: Date; id: string }>;
export type OperationsCursorPage<T> = Readonly<{ items: readonly T[]; nextCursor?: string }>;

export type OperationEventInput = Readonly<{
  workspaceId: string;
  actorUserId?: number;
  action: string;
  resourceType: string;
  resourceId?: string;
  metadata?: OperationMetadata;
  notification?: Readonly<{
    userIds: readonly number[];
    type: string;
    title: string;
    body?: string;
    actionPath?: string;
    metadata?: OperationMetadata;
  }>;
}>;

export interface OperationsEventWriter {
  emit(input: OperationEventInput): Promise<void>;
}

export type OperationsAuditFilter = Readonly<{
  page: OperationsPage;
  action?: string;
  resourceType?: string;
  actorUserId?: number;
}>;

export type OperationsRepositoryAuditRow = Readonly<{
  id: string;
  workspaceId: string;
  actorUserId: number | null;
  actorName: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  metadata: string;
  createdAt: Date;
}>;

export type OperationsRepositoryNotificationRow = Readonly<{
  id: string;
  workspaceId: string;
  userId: number;
  type: string;
  title: string;
  body: string | null;
  actionPath: string | null;
  metadata: string;
  readAt: Date | null;
  createdAt: Date;
}>;

export type OperationsReadiness = Readonly<{
  workspaceName: string;
  timezone: string;
  workflowCount: number;
  executionCount: number;
  memberCount: number;
}>;

export type OperationsDashboardCounts = Readonly<{
  workflowCount: number;
  memberCount: number;
  executionCount: number;
  succeededExecutionCount: number;
  failedExecutionCount: number;
  lastExecutionAt: Date | null;
}>;

export type OperationsExecutionTrendRow = Readonly<{
  status: import("@flowforge/common").ExecutionStatus;
  createdAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
}>;

export type OperationsSearchRows = Readonly<{
  workflows: readonly Readonly<{ id: string; name: string; description: string | null; updatedAt: Date }>[];
  members: readonly Readonly<{ id: string; name: string | null; email: string | null; role: WorkspaceRole; createdAt: Date }>[];
  activity: readonly OperationsRepositoryAuditRow[];
}>;
