CREATE TABLE `github_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`repo_id` integer NOT NULL,
	`owner_id` integer NOT NULL,
	`installation_id` integer NOT NULL,
	`repo_full_name` text NOT NULL,
	`default_branch` text,
	`status` text NOT NULL,
	`needs_full_read` integer DEFAULT false NOT NULL,
	`read_started_at` integer,
	`connected_by` text,
	`connected_at` integer NOT NULL,
	`last_attempt_at` integer,
	`last_read_at` integer,
	`last_read_branch` text,
	`last_read_commit` text,
	`last_error_code` text,
	`last_error_detail` text,
	`last_error_at` integer,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`connected_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `github_connections_project_id_unique` ON `github_connections` (`project_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `github_connections_repo_id_unique` ON `github_connections` (`repo_id`);--> statement-breakpoint
CREATE TABLE `github_deliveries` (
	`delivery_id` text PRIMARY KEY NOT NULL,
	`event` text NOT NULL,
	`received_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `github_deliveries_received_at_idx` ON `github_deliveries` (`received_at`);--> statement-breakpoint
CREATE TABLE `github_installations` (
	`id` integer PRIMARY KEY NOT NULL,
	`account_login` text NOT NULL,
	`account_id` integer NOT NULL,
	`account_type` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `github_repositories` (
	`id` integer PRIMARY KEY NOT NULL,
	`installation_id` integer NOT NULL,
	`full_name` text NOT NULL,
	`available` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`installation_id`) REFERENCES `github_installations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `github_repositories_installation_id_idx` ON `github_repositories` (`installation_id`);--> statement-breakpoint
ALTER TABLE `snapshots` ADD `source` text DEFAULT 'token' NOT NULL;