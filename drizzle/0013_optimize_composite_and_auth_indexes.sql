DROP INDEX `expense_user_id_period_id_idx`;--> statement-breakpoint
CREATE INDEX `expense_user_period_date_idx` ON `expense` (`user_id`,`period_id`,`date`,`created_at`);--> statement-breakpoint
CREATE INDEX `expense_user_period_amount_idx` ON `expense` (`user_id`,`period_id`,`amount`,`date`,`created_at`);--> statement-breakpoint
CREATE INDEX `expense_user_period_category_amount_idx` ON `expense` (`user_id`,`period_id`,`category_id`,`amount`);--> statement-breakpoint
DROP INDEX `monthly_period_user_id_status_idx`;--> statement-breakpoint
CREATE INDEX `monthly_period_user_status_start_idx` ON `monthly_period` (`user_id`,`status`,`start_date`,`created_at`);--> statement-breakpoint
CREATE INDEX `account_user_id_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE INDEX `session_user_id_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE INDEX `two_factor_user_id_idx` ON `two_factor` (`user_id`);--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);