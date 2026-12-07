import { mysqlEnum, mysqlTable, int, bigint, boolean, datetime, index, text, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

const userStatus = mysqlEnum("user_status", ["active", "disabled"]);
const userRole = mysqlEnum("user_role", ["user", "admin"]);
const workspaceRole = mysqlEnum("workspace_role", ["owner", "admin", "editor", "viewer"]);
const workspaceTheme = mysqlEnum("workspace_theme", ["system", "light", "dark"]);
const invitationStatus = mysqlEnum("invitation_status", ["pending", "accepted", "revoked", "expired"]);
const invitationRole = mysqlEnum("invitation_role", ["admin", "editor", "viewer"]);
const executionStatus = mysqlEnum("execution_status", ["pending", "queued", "running", "retrying", "cancelling", "cancelled", "succeeded", "failed", "stalled"]);
const stepStatus = mysqlEnum("execution_step_status", ["pending", "ready", "running", "waiting", "skipped", "succeeded", "failed", "retrying", "cancelled"]);
const queueStatus = mysqlEnum("queue_status", ["queued", "claimed", "completed", "failed", "dead"]);
const queueType = mysqlEnum("queue_type", ["execution", "retry"]);
const credentialScheme = mysqlEnum("credential_scheme", ["none", "bearer", "basic", "api_key", "custom_header", "oauth2"]);
const credentialStatus = mysqlEnum("credential_status", ["approved", "revoked"]);
const providerUsageStatus = mysqlEnum("provider_usage_status", ["succeeded", "failed", "cancelled"]);
const triggerType = mysqlEnum("trigger_type", ["schedule", "webhook"]);

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("open_id", { length: 255 }),
  email: varchar("email", { length: 320 }),
  name: varchar("name", { length: 255 }),
  passwordHash: varchar("password_hash", { length: 255 }),
  status: userStatus.notNull().default("active"),
  loginMethod: varchar("login_method", { length: 64 }),
  role: userRole.notNull().default("user"),
  createdAt: datetime("created_at").notNull().$defaultFn(() => new Date()),
  updatedAt: datetime("updated_at").notNull().default(new Date()),
  lastSignedIn: datetime("last_signed_in"),
}, table => ({ emailUnique: uniqueIndex("users_email_unique").on(table.email), openIdUnique: uniqueIndex("users_open_id_unique").on(table.openId) }));

export const authSessions = mysqlTable("auth_sessions", {
  id: varchar("id", { length: 64 }).primaryKey(),
  userId: int("user_id").notNull(),
  tokenHash: varchar("token_hash", { length: 128 }).notNull(),
  expiresAt: datetime("expires_at").notNull(),
  createdAt: datetime("created_at").notNull(),
  lastSeenAt: datetime("last_seen_at").notNull(),
}, table => ({ tokenUnique: uniqueIndex("auth_sessions_token_unique").on(table.tokenHash), userIndex: index("auth_sessions_user_idx").on(table.userId), expiryIndex: index("auth_sessions_expiry_idx").on(table.expiresAt) }));

export const passwordResetTokens = mysqlTable("password_reset_tokens", {
  tokenHash: varchar("token_hash", { length: 128 }).primaryKey(),
  userId: int("user_id").notNull(),
  expiresAt: datetime("expires_at").notNull(),
  consumedAt: datetime("consumed_at"),
  createdAt: datetime("created_at").notNull(),
}, table => ({ userIndex: index("password_reset_tokens_user_idx").on(table.userId), expiryIndex: index("password_reset_tokens_expiry_idx").on(table.expiresAt) }));

export const userMfa = mysqlTable("user_mfa", {
  userId: int("user_id").primaryKey(),
  secretCiphertext: varchar("secret_ciphertext", { length: 512 }).notNull(),
  recoveryCodeHashes: text("recovery_code_hashes").notNull().default("[]"),
  enabled: boolean("enabled").notNull().default(false),
  createdAt: datetime("created_at").notNull(),
  updatedAt: datetime("updated_at").notNull(),
});

export const workspaces = mysqlTable("workspaces", {
  id: varchar("id", { length: 64 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  slug: varchar("slug", { length: 255 }).notNull(),
  description: text("description"),
  ownerId: int("owner_id").notNull(),
  timezone: varchar("timezone", { length: 64 }).notNull().default("UTC"),
  executionDefaults: text("execution_defaults").notNull().default("{}"),
  themePreference: workspaceTheme.notNull().default("system"),
  createdAt: datetime("created_at").notNull(),
  updatedAt: datetime("updated_at").notNull(),
}, table => ({ slugUnique: uniqueIndex("workspaces_slug_unique").on(table.slug), ownerIndex: index("workspaces_owner_idx").on(table.ownerId) }));

export const workspaceMembers = mysqlTable("workspace_members", {
  id: varchar("id", { length: 64 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 64 }).notNull(),
  userId: int("user_id").notNull(),
  role: workspaceRole.notNull(),
  createdAt: datetime("created_at").notNull(),
}, table => ({ workspaceUserUnique: uniqueIndex("workspace_members_workspace_user_unique").on(table.workspaceId, table.userId), workspaceIndex: index("workspace_members_workspace_idx").on(table.workspaceId), userIndex: index("workspace_members_user_idx").on(table.userId) }));

export const workspaceInvitations = mysqlTable("workspace_invitations", {
  id: varchar("id", { length: 64 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 64 }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  role: invitationRole.notNull(),
  createdByUserId: int("created_by_user_id").notNull(),
  tokenHash: varchar("token_hash", { length: 128 }).notNull(),
  activeKey: varchar("active_key", { length: 400 }),
  status: invitationStatus.notNull(),
  expiresAt: datetime("expires_at").notNull(),
  acceptedAt: datetime("accepted_at"),
  revokedAt: datetime("revoked_at"),
  createdAt: datetime("created_at").notNull(),
  updatedAt: datetime("updated_at").notNull(),
}, table => ({ tokenUnique: uniqueIndex("workspace_invitations_token_unique").on(table.tokenHash), activeIndex: index("workspace_invitations_active_idx").on(table.activeKey), workspaceIndex: index("workspace_invitations_workspace_idx").on(table.workspaceId) }));

export const workflows = mysqlTable("workflows", {
  id: varchar("id", { length: 64 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 64 }).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  description: text("description"),
  schemaVersion: varchar("schema_version", { length: 32 }).notNull(),
  definition: text("definition").notNull(),
  createdAt: datetime("created_at").notNull(),
  updatedAt: datetime("updated_at").notNull(),
}, table => ({ workspaceIndex: index("workflows_workspace_idx").on(table.workspaceId), updatedIndex: index("workflows_updated_idx").on(table.updatedAt) }));

export const workflowTriggers = mysqlTable("workflow_triggers", {
  id: varchar("id", { length: 64 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 64 }).notNull(),
  workflowId: varchar("workflow_id", { length: 64 }).notNull(),
  type: triggerType.notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  schedule: varchar("schedule", { length: 64 }),
  secretHash: varchar("secret_hash", { length: 128 }),
  enabled: boolean("enabled").notNull().default(true),
  nextRunAt: datetime("next_run_at"),
  createdByUserId: int("created_by_user_id").notNull(),
  createdAt: datetime("created_at").notNull(),
  updatedAt: datetime("updated_at").notNull(),
}, table => ({ workspaceIndex: index("workflow_triggers_workspace_idx").on(table.workspaceId, table.workflowId), dueIndex: index("workflow_triggers_due_idx").on(table.enabled, table.nextRunAt), webhookIndex: index("workflow_triggers_webhook_idx").on(table.id, table.type) }));

export const executions = mysqlTable("executions", {
  id: varchar("id", { length: 64 }).primaryKey(),
  workflowId: varchar("workflow_id", { length: 64 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 64 }),
  createdByUserId: int("created_by_user_id"),
  workflowVersion: varchar("workflow_version", { length: 128 }).notNull(),
  workflowSnapshot: text("workflow_snapshot"),
  triggerType: varchar("trigger_type", { length: 64 }).notNull().default("manual"),
  idempotencyKey: varchar("idempotency_key", { length: 128 }),
  inputFingerprint: varchar("input_fingerprint", { length: 128 }),
  status: executionStatus.notNull(),
  currentAttempt: int("current_attempt").notNull().default(0),
  maxAttempts: int("max_attempts").notNull().default(1),
  cancellationRequested: boolean("cancellation_requested").notNull().default(false),
  cancellationRequestedByUserId: int("cancellation_requested_by_user_id"),
  cancellationRequestedAt: datetime("cancellation_requested_at"),
  cancellationReason: varchar("cancellation_reason", { length: 500 }),
  lastHeartbeatAt: datetime("last_heartbeat_at"),
  input: text("input"),
  output: text("output"),
  error: text("error"),
  startedAt: datetime("started_at"),
  completedAt: datetime("completed_at"),
  createdAt: datetime("created_at").notNull(),
  updatedAt: datetime("updated_at").notNull(),
}, table => ({ workflowIndex: index("executions_workflow_idx").on(table.workflowId, table.createdAt), workspaceIndex: index("executions_workspace_idx").on(table.workspaceId, table.createdAt), idempotencyUnique: uniqueIndex("executions_idempotency_unique").on(table.workspaceId, table.workflowId, table.createdByUserId, table.idempotencyKey) }));

export const executionSteps = mysqlTable("execution_steps", {
  id: varchar("id", { length: 64 }).primaryKey(),
  executionId: varchar("execution_id", { length: 64 }).notNull(),
  nodeId: varchar("node_id", { length: 255 }).notNull(),
  nodeType: varchar("node_type", { length: 128 }).notNull(),
  status: stepStatus.notNull(),
  sequence: int("sequence").notNull(),
  input: text("input"),
  output: text("output"),
  error: text("error"),
  startedAt: datetime("started_at"),
  completedAt: datetime("completed_at"),
  durationMs: int("duration_ms"),
}, table => ({ executionSequenceUnique: uniqueIndex("execution_steps_execution_sequence_unique").on(table.executionId, table.sequence), executionIndex: index("execution_steps_execution_idx").on(table.executionId) }));

export const executionJobs = mysqlTable("execution_jobs", {
  id: varchar("id", { length: 64 }).primaryKey(),
  executionId: varchar("execution_id", { length: 64 }).notNull(),
  workspaceId: varchar("workspace_id", { length: 64 }).notNull(),
  workflowId: varchar("workflow_id", { length: 64 }).notNull(),
  type: queueType.notNull(),
  status: queueStatus.notNull(),
  attempt: int("attempt").notNull(),
  maxAttempts: int("max_attempts").notNull(),
  runAfter: datetime("run_after").notNull(),
  leaseOwner: varchar("lease_owner", { length: 128 }),
  leaseExpiresAt: datetime("lease_expires_at"),
  lastError: text("last_error"),
  createdAt: datetime("created_at").notNull(),
  updatedAt: datetime("updated_at").notNull(),
}, table => ({ queueIndex: index("execution_jobs_queue_idx").on(table.status, table.runAfter), executionIndex: index("execution_jobs_execution_idx").on(table.executionId) }));

export const executionEvents = mysqlTable("execution_events", {
  id: varchar("id", { length: 64 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 64 }).notNull(),
  executionId: varchar("execution_id", { length: 64 }).notNull(),
  sequence: int("sequence").notNull(),
  type: varchar("type", { length: 128 }).notNull(),
  nodeId: varchar("node_id", { length: 255 }),
  data: text("data").notNull(),
  createdAt: datetime("created_at").notNull(),
}, table => ({ executionSequenceUnique: uniqueIndex("execution_events_execution_sequence_unique").on(table.executionId, table.sequence), executionIndex: index("execution_events_execution_idx").on(table.executionId, table.sequence) }));

export const workspaceCredentialReferences = mysqlTable("workspace_credential_references", {
  id: varchar("id", { length: 64 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 64 }).notNull(),
  label: varchar("label", { length: 120 }).notNull(),
  authorizationScheme: credentialScheme.notNull(),
  status: credentialStatus.notNull(),
  createdByUserId: int("created_by_user_id").notNull(),
  createdAt: datetime("created_at").notNull(),
  updatedAt: datetime("updated_at").notNull(),
}, table => ({ workspaceIndex: index("credential_references_workspace_idx").on(table.workspaceId) }));

export const workspaceAiProviderSettings = mysqlTable("workspace_ai_provider_settings", {
  id: varchar("id", { length: 64 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 64 }).notNull(),
  defaultProvider: varchar("default_provider", { length: 64 }).notNull(),
  defaultModel: varchar("default_model", { length: 128 }).notNull(),
  fallbackProvider: varchar("fallback_provider", { length: 64 }),
  fallbackModel: varchar("fallback_model", { length: 128 }),
  credentialReferenceId: varchar("credential_reference_id", { length: 64 }),
  temperatureMilli: int("temperature_milli").notNull(),
  maxTokens: int("max_tokens").notNull(),
  executionTimeoutMs: int("execution_timeout_ms").notNull(),
  dailyTokenQuota: int("daily_token_quota").notNull(),
  monthlyCostQuotaMicros: bigint("monthly_cost_quota_micros", { mode: "number" }).notNull(),
  perMinuteRequestLimit: int("per_minute_request_limit").notNull(),
  createdAt: datetime("created_at").notNull(),
  updatedAt: datetime("updated_at").notNull(),
}, table => ({ workspaceUnique: uniqueIndex("workspace_ai_provider_settings_workspace_unique").on(table.workspaceId) }));

export const aiProviderUsage = mysqlTable("ai_provider_usage", {
  id: varchar("id", { length: 64 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 64 }).notNull(),
  workflowId: varchar("workflow_id", { length: 64 }).notNull(),
  executionId: varchar("execution_id", { length: 64 }).notNull(),
  nodeId: varchar("node_id", { length: 255 }).notNull(),
  providerId: varchar("provider_id", { length: 64 }).notNull(),
  modelId: varchar("model_id", { length: 128 }).notNull(),
  status: providerUsageStatus.notNull(),
  promptTokens: int("prompt_tokens").notNull(),
  completionTokens: int("completion_tokens").notNull(),
  totalTokens: int("total_tokens").notNull(),
  estimatedCostMicros: bigint("estimated_cost_micros", { mode: "number" }).notNull(),
  durationMs: int("duration_ms").notNull(),
  retryCount: int("retry_count").notNull(),
  fallbackIndex: int("fallback_index").notNull(),
  errorCode: varchar("error_code", { length: 128 }),
  createdAt: datetime("created_at").notNull(),
}, table => ({ workspaceCreatedIndex: index("ai_provider_usage_workspace_created_idx").on(table.workspaceId, table.createdAt) }));

export const workspaceAuditEvents = mysqlTable("workspace_audit_events", {
  id: varchar("id", { length: 64 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 64 }).notNull(),
  actorUserId: int("actor_user_id"),
  action: varchar("action", { length: 160 }).notNull(),
  resourceType: varchar("resource_type", { length: 80 }).notNull(),
  resourceId: varchar("resource_id", { length: 255 }),
  metadata: text("metadata").notNull().default("{}"),
  createdAt: datetime("created_at").notNull(),
}, table => ({ workspaceCreatedIndex: index("workspace_audit_workspace_created_idx").on(table.workspaceId, table.createdAt) }));

export const userNotifications = mysqlTable("user_notifications", {
  id: varchar("id", { length: 64 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 64 }).notNull(),
  userId: int("user_id").notNull(),
  type: varchar("type", { length: 80 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  body: text("body"),
  actionPath: varchar("action_path", { length: 500 }),
  metadata: text("metadata").notNull().default("{}"),
  readAt: datetime("read_at"),
  createdAt: datetime("created_at").notNull(),
}, table => ({ userCreatedIndex: index("user_notifications_user_created_idx").on(table.userId, table.createdAt), unreadIndex: index("user_notifications_unread_idx").on(table.workspaceId, table.userId, table.readAt) }));

export const userNotificationPreferences = mysqlTable("user_notification_preferences", {
  id: varchar("id", { length: 64 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 64 }).notNull(),
  userId: int("user_id").notNull(),
  inProductEnabled: boolean("in_product_enabled").notNull().default(true),
  executionFailureEnabled: boolean("execution_failure_enabled").notNull().default(true),
  collaborationEnabled: boolean("collaboration_enabled").notNull().default(true),
  createdAt: datetime("created_at").notNull(),
  updatedAt: datetime("updated_at").notNull(),
}, table => ({ workspaceUserUnique: uniqueIndex("notification_preferences_workspace_user_unique").on(table.workspaceId, table.userId) }));

export const workspaceOnboarding = mysqlTable("workspace_onboarding", {
  id: varchar("id", { length: 64 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 64 }).notNull(),
  userId: int("user_id").notNull(),
  dismissedAt: datetime("dismissed_at"),
  completedAt: datetime("completed_at"),
  createdAt: datetime("created_at").notNull(),
  updatedAt: datetime("updated_at").notNull(),
}, table => ({ workspaceUserUnique: uniqueIndex("onboarding_workspace_user_unique").on(table.workspaceId, table.userId) }));

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
