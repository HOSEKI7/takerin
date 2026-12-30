ALTER TABLE `monthly_period` ADD `income_mode` text DEFAULT 'with_income' NOT NULL;--> statement-breakpoint
ALTER TABLE `user_settings` ADD `income_mode` text DEFAULT 'with_income' NOT NULL;