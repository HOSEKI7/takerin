CREATE TABLE `notification_preference` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`push_enabled` integer DEFAULT false NOT NULL,
	`daily_expense_reminder` integer DEFAULT true NOT NULL,
	`daily_reminder_hour` integer DEFAULT 20 NOT NULL,
	`payday_reminder` integer DEFAULT true NOT NULL,
	`h_minus_lock_reminder` integer DEFAULT true NOT NULL,
	`budget_alert_threshold` integer DEFAULT 80 NOT NULL,
	`savings_milestone_enabled` integer DEFAULT true NOT NULL,
	`blog_updates_enabled` integer DEFAULT true NOT NULL,
	`timezone` text DEFAULT 'Asia/Jakarta' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notification_preference_user_id_uidx` ON `notification_preference` (`user_id`);--> statement-breakpoint
CREATE TABLE `push_subscription` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`device_label` text NOT NULL,
	`user_agent` text,
	`last_used_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscription_endpoint_uidx` ON `push_subscription` (`endpoint`);--> statement-breakpoint
CREATE INDEX `push_subscription_user_id_idx` ON `push_subscription` (`user_id`);