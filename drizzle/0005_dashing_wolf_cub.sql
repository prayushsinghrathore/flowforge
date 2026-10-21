-- Expand first so existing `member` values can be migrated without coercion.
ALTER TABLE `workspace_members` MODIFY COLUMN `workspace_role` enum('owner','admin','member','editor','viewer') NOT NULL;
--> statement-breakpoint
UPDATE `workspace_members` SET `workspace_role` = 'editor' WHERE `workspace_role` = 'member';
--> statement-breakpoint
ALTER TABLE `workspace_members` MODIFY COLUMN `workspace_role` enum('owner','admin','editor','viewer') NOT NULL;
--> statement-breakpoint
-- token_hash is already unique in the initial schema; enforce uniqueness for active invitations too.
ALTER TABLE `workspace_invitations` ADD CONSTRAINT `workspace_invitations_active_key_unique` UNIQUE(`active_key`);
