CREATE TABLE `project_days` (
	`project_id` text NOT NULL,
	`day` text NOT NULL,
	`stages_json` text NOT NULL,
	`recorded_at` integer NOT NULL,
	PRIMARY KEY(`project_id`, `day`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `projects` ADD `history_backfilled_at` integer;