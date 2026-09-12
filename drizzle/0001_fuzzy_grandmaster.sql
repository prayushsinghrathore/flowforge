CREATE TABLE `workflow_triggers` (
	`id` varchar(64) NOT NULL,
	`workspace_id` varchar(64) NOT NULL,
	`workflow_id` varchar(64) NOT NULL,
	`trigger_type` enum('schedule','webhook') NOT NULL,
	`name` varchar(160) NOT NULL,
	`schedule` varchar(64),
	`secret_hash` varchar(128),
	`enabled` boolean NOT NULL DEFAULT true,
	`next_run_at` datetime,
	`created_by_user_id` int NOT NULL,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL,
	CONSTRAINT `workflow_triggers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `users` MODIFY COLUMN `updated_at` datetime NOT NULL DEFAULT '2026-09-07 22:50:08.481';--> statement-breakpoint
CREATE INDEX `workflow_triggers_workspace_idx` ON `workflow_triggers` (`workspace_id`,`workflow_id`);--> statement-breakpoint
CREATE INDEX `workflow_triggers_due_idx` ON `workflow_triggers` (`enabled`,`next_run_at`);--> statement-breakpoint
CREATE INDEX `workflow_triggers_webhook_idx` ON `workflow_triggers` (`id`,`trigger_type`);