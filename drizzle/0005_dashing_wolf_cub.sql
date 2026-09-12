UPDATE `workspace_members` SET `role` = 'editor' WHERE `role` = 'member';
ALTER TABLE `workspace_members` MODIFY COLUMN `role` enum('owner','admin','editor','viewer');
ALTER TABLE `workspace_invitations` ADD CONSTRAINT `workspace_invitations_tokenHash_unique` UNIQUE(`tokenHash`);
ALTER TABLE `workspace_invitations` ADD CONSTRAINT `workspace_invitations_activeKey_unique` UNIQUE(`activeKey`);
