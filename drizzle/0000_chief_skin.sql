CREATE TABLE `ai_provider_usage` (
	`id` varchar(64) NOT NULL,
	`workspace_id` varchar(64) NOT NULL,
	`workflow_id` varchar(64) NOT NULL,
	`execution_id` varchar(64) NOT NULL,
	`node_id` varchar(255) NOT NULL,
	`provider_id` varchar(64) NOT NULL,
	`model_id` varchar(128) NOT NULL,
	`provider_usage_status` enum('succeeded','failed','cancelled') NOT NULL,
	`prompt_tokens` int NOT NULL,
	`completion_tokens` int NOT NULL,
	`total_tokens` int NOT NULL,
	`estimated_cost_micros` bigint NOT NULL,
	`duration_ms` int NOT NULL,
	`retry_count` int NOT NULL,
	`fallback_index` int NOT NULL,
	`error_code` varchar(128),
	`created_at` datetime NOT NULL,
	CONSTRAINT `ai_provider_usage_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `auth_sessions` (
	`id` varchar(64) NOT NULL,
	`user_id` int NOT NULL,
	`token_hash` varchar(128) NOT NULL,
	`expires_at` datetime NOT NULL,
	`created_at` datetime NOT NULL,
	`last_seen_at` datetime NOT NULL,
	CONSTRAINT `auth_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `auth_sessions_token_unique` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `execution_events` (
	`id` varchar(64) NOT NULL,
	`workspace_id` varchar(64) NOT NULL,
	`execution_id` varchar(64) NOT NULL,
	`sequence` int NOT NULL,
	`type` varchar(128) NOT NULL,
	`node_id` varchar(255),
	`data` text NOT NULL,
	`created_at` datetime NOT NULL,
	CONSTRAINT `execution_events_id` PRIMARY KEY(`id`),
	CONSTRAINT `execution_events_execution_sequence_unique` UNIQUE(`execution_id`,`sequence`)
);
--> statement-breakpoint
CREATE TABLE `execution_jobs` (
	`id` varchar(64) NOT NULL,
	`execution_id` varchar(64) NOT NULL,
	`workspace_id` varchar(64) NOT NULL,
	`workflow_id` varchar(64) NOT NULL,
	`queue_type` enum('execution','retry') NOT NULL,
	`queue_status` enum('queued','claimed','completed','failed','dead') NOT NULL,
	`attempt` int NOT NULL,
	`max_attempts` int NOT NULL,
	`run_after` datetime NOT NULL,
	`lease_owner` varchar(128),
	`lease_expires_at` datetime,
	`last_error` text,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL,
	CONSTRAINT `execution_jobs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `execution_steps` (
	`id` varchar(64) NOT NULL,
	`execution_id` varchar(64) NOT NULL,
	`node_id` varchar(255) NOT NULL,
	`node_type` varchar(128) NOT NULL,
	`execution_step_status` enum('pending','ready','running','waiting','skipped','succeeded','failed','retrying','cancelled') NOT NULL,
	`sequence` int NOT NULL,
	`input` text,
	`output` text,
	`error` text,
	`started_at` datetime,
	`completed_at` datetime,
	`duration_ms` int,
	CONSTRAINT `execution_steps_id` PRIMARY KEY(`id`),
	CONSTRAINT `execution_steps_execution_sequence_unique` UNIQUE(`execution_id`,`sequence`)
);
--> statement-breakpoint
CREATE TABLE `executions` (
	`id` varchar(64) NOT NULL,
	`workflow_id` varchar(64) NOT NULL,
	`workspace_id` varchar(64),
	`created_by_user_id` int,
	`workflow_version` varchar(128) NOT NULL,
	`workflow_snapshot` text,
	`trigger_type` varchar(64) NOT NULL DEFAULT 'manual',
	`idempotency_key` varchar(128),
	`input_fingerprint` varchar(128),
	`execution_status` enum('pending','queued','running','retrying','cancelling','cancelled','succeeded','failed','stalled') NOT NULL,
	`current_attempt` int NOT NULL DEFAULT 0,
	`max_attempts` int NOT NULL DEFAULT 1,
	`cancellation_requested` boolean NOT NULL DEFAULT false,
	`cancellation_requested_by_user_id` int,
	`cancellation_requested_at` datetime,
	`cancellation_reason` varchar(500),
	`last_heartbeat_at` datetime,
	`input` text,
	`output` text,
	`error` text,
	`started_at` datetime,
	`completed_at` datetime,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL,
	CONSTRAINT `executions_id` PRIMARY KEY(`id`),
	CONSTRAINT `executions_idempotency_unique` UNIQUE(`workspace_id`,`workflow_id`,`created_by_user_id`,`idempotency_key`)
);
--> statement-breakpoint
CREATE TABLE `user_notification_preferences` (
	`id` varchar(64) NOT NULL,
	`workspace_id` varchar(64) NOT NULL,
	`user_id` int NOT NULL,
	`in_product_enabled` boolean NOT NULL DEFAULT true,
	`execution_failure_enabled` boolean NOT NULL DEFAULT true,
	`collaboration_enabled` boolean NOT NULL DEFAULT true,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL,
	CONSTRAINT `user_notification_preferences_id` PRIMARY KEY(`id`),
	CONSTRAINT `notification_preferences_workspace_user_unique` UNIQUE(`workspace_id`,`user_id`)
);
--> statement-breakpoint
CREATE TABLE `user_notifications` (
	`id` varchar(64) NOT NULL,
	`workspace_id` varchar(64) NOT NULL,
	`user_id` int NOT NULL,
	`type` varchar(80) NOT NULL,
	`title` varchar(255) NOT NULL,
	`body` text,
	`action_path` varchar(500),
	`metadata` text NOT NULL DEFAULT ('{}'),
	`read_at` datetime,
	`created_at` datetime NOT NULL,
	CONSTRAINT `user_notifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`open_id` varchar(255),
	`email` varchar(320),
	`name` varchar(255),
	`password_hash` varchar(255),
	`user_status` enum('active','disabled') NOT NULL DEFAULT 'active',
	`login_method` varchar(64),
	`user_role` enum('user','admin') NOT NULL DEFAULT 'user',
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL DEFAULT '2026-09-07 22:38:37.600',
	`last_signed_in` datetime,
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_email_unique` UNIQUE(`email`),
	CONSTRAINT `users_open_id_unique` UNIQUE(`open_id`)
);
--> statement-breakpoint
CREATE TABLE `workflows` (
	`id` varchar(64) NOT NULL,
	`workspace_id` varchar(64) NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`schema_version` varchar(32) NOT NULL,
	`definition` text NOT NULL,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL,
	CONSTRAINT `workflows_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `workspace_ai_provider_settings` (
	`id` varchar(64) NOT NULL,
	`workspace_id` varchar(64) NOT NULL,
	`default_provider` varchar(64) NOT NULL,
	`default_model` varchar(128) NOT NULL,
	`fallback_provider` varchar(64),
	`fallback_model` varchar(128),
	`credential_reference_id` varchar(64),
	`temperature_milli` int NOT NULL,
	`max_tokens` int NOT NULL,
	`execution_timeout_ms` int NOT NULL,
	`daily_token_quota` int NOT NULL,
	`monthly_cost_quota_micros` bigint NOT NULL,
	`per_minute_request_limit` int NOT NULL,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL,
	CONSTRAINT `workspace_ai_provider_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `workspace_ai_provider_settings_workspace_unique` UNIQUE(`workspace_id`)
);
--> statement-breakpoint
CREATE TABLE `workspace_audit_events` (
	`id` varchar(64) NOT NULL,
	`workspace_id` varchar(64) NOT NULL,
	`actor_user_id` int,
	`action` varchar(160) NOT NULL,
	`resource_type` varchar(80) NOT NULL,
	`resource_id` varchar(255),
	`metadata` text NOT NULL DEFAULT ('{}'),
	`created_at` datetime NOT NULL,
	CONSTRAINT `workspace_audit_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `workspace_credential_references` (
	`id` varchar(64) NOT NULL,
	`workspace_id` varchar(64) NOT NULL,
	`label` varchar(120) NOT NULL,
	`credential_scheme` enum('none','bearer','basic','api_key','custom_header','oauth2') NOT NULL,
	`credential_status` enum('approved','revoked') NOT NULL,
	`created_by_user_id` int NOT NULL,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL,
	CONSTRAINT `workspace_credential_references_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `workspace_invitations` (
	`id` varchar(64) NOT NULL,
	`workspace_id` varchar(64) NOT NULL,
	`email` varchar(320) NOT NULL,
	`invitation_role` enum('admin','editor','viewer') NOT NULL,
	`created_by_user_id` int NOT NULL,
	`token_hash` varchar(128) NOT NULL,
	`active_key` varchar(400),
	`invitation_status` enum('pending','accepted','revoked','expired') NOT NULL,
	`expires_at` datetime NOT NULL,
	`accepted_at` datetime,
	`revoked_at` datetime,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL,
	CONSTRAINT `workspace_invitations_id` PRIMARY KEY(`id`),
	CONSTRAINT `workspace_invitations_token_unique` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `workspace_members` (
	`id` varchar(64) NOT NULL,
	`workspace_id` varchar(64) NOT NULL,
	`user_id` int NOT NULL,
	`workspace_role` enum('owner','admin','editor','viewer') NOT NULL,
	`created_at` datetime NOT NULL,
	CONSTRAINT `workspace_members_id` PRIMARY KEY(`id`),
	CONSTRAINT `workspace_members_workspace_user_unique` UNIQUE(`workspace_id`,`user_id`)
);
--> statement-breakpoint
CREATE TABLE `workspace_onboarding` (
	`id` varchar(64) NOT NULL,
	`workspace_id` varchar(64) NOT NULL,
	`user_id` int NOT NULL,
	`dismissed_at` datetime,
	`completed_at` datetime,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL,
	CONSTRAINT `workspace_onboarding_id` PRIMARY KEY(`id`),
	CONSTRAINT `onboarding_workspace_user_unique` UNIQUE(`workspace_id`,`user_id`)
);
--> statement-breakpoint
CREATE TABLE `workspaces` (
	`id` varchar(64) NOT NULL,
	`name` varchar(255) NOT NULL,
	`slug` varchar(255) NOT NULL,
	`description` text,
	`owner_id` int NOT NULL,
	`timezone` varchar(64) NOT NULL DEFAULT 'UTC',
	`execution_defaults` text NOT NULL DEFAULT ('{}'),
	`workspace_theme` enum('system','light','dark') NOT NULL DEFAULT 'system',
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL,
	CONSTRAINT `workspaces_id` PRIMARY KEY(`id`),
	CONSTRAINT `workspaces_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE INDEX `ai_provider_usage_workspace_created_idx` ON `ai_provider_usage` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `auth_sessions_user_idx` ON `auth_sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `auth_sessions_expiry_idx` ON `auth_sessions` (`expires_at`);--> statement-breakpoint
CREATE INDEX `execution_events_execution_idx` ON `execution_events` (`execution_id`,`sequence`);--> statement-breakpoint
CREATE INDEX `execution_jobs_queue_idx` ON `execution_jobs` (`queue_status`,`run_after`);--> statement-breakpoint
CREATE INDEX `execution_jobs_execution_idx` ON `execution_jobs` (`execution_id`);--> statement-breakpoint
CREATE INDEX `execution_steps_execution_idx` ON `execution_steps` (`execution_id`);--> statement-breakpoint
CREATE INDEX `executions_workflow_idx` ON `executions` (`workflow_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `executions_workspace_idx` ON `executions` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `user_notifications_user_created_idx` ON `user_notifications` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `user_notifications_unread_idx` ON `user_notifications` (`workspace_id`,`user_id`,`read_at`);--> statement-breakpoint
CREATE INDEX `workflows_workspace_idx` ON `workflows` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `workflows_updated_idx` ON `workflows` (`updated_at`);--> statement-breakpoint
CREATE INDEX `workspace_audit_workspace_created_idx` ON `workspace_audit_events` (`workspace_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `credential_references_workspace_idx` ON `workspace_credential_references` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `workspace_invitations_active_idx` ON `workspace_invitations` (`active_key`);--> statement-breakpoint
CREATE INDEX `workspace_invitations_workspace_idx` ON `workspace_invitations` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `workspace_members_workspace_idx` ON `workspace_members` (`workspace_id`);--> statement-breakpoint
CREATE INDEX `workspace_members_user_idx` ON `workspace_members` (`user_id`);--> statement-breakpoint
CREATE INDEX `workspaces_owner_idx` ON `workspaces` (`owner_id`);