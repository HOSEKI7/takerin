CREATE TABLE `in_app_notification` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`data_json` text NOT NULL,
	`action_url` text,
	`read_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `in_app_notification_user_created_idx` ON `in_app_notification` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `in_app_notification_user_read_idx` ON `in_app_notification` (`user_id`,`read_at`);--> statement-breakpoint
CREATE TABLE `notification_dispatch_log` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`event_key` text NOT NULL,
	`sent_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notification_dispatch_log_user_event_uidx` ON `notification_dispatch_log` (`user_id`,`event_key`);