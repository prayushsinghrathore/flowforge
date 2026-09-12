CREATE TABLE `user_mfa` (
	`user_id` int NOT NULL,
	`secret_ciphertext` varchar(512) NOT NULL,
	`recovery_code_hashes` text NOT NULL DEFAULT ('[]'),
	`enabled` boolean NOT NULL DEFAULT false,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL,
	CONSTRAINT `user_mfa_user_id` PRIMARY KEY(`user_id`)
);
