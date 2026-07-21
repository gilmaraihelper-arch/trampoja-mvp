CREATE TABLE `applications` (
	`id` text PRIMARY KEY NOT NULL,
	`shift_id` text NOT NULL,
	`freelancer_id` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`message` text,
	`decided_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `applications_shift_freelancer_uniq` ON `applications` (`shift_id`,`freelancer_id`);--> statement-breakpoint
CREATE TABLE `messages` (
	`id` text PRIMARY KEY NOT NULL,
	`shift_id` text NOT NULL,
	`sender_id` text NOT NULL,
	`sender_type` text NOT NULL,
	`body` text NOT NULL,
	`read_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`shift_id` text NOT NULL,
	`freelancer_id` text NOT NULL,
	`restaurant_id` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`bonus_cents` integer DEFAULT 0 NOT NULL,
	`currency` text DEFAULT 'BRL' NOT NULL,
	`method` text DEFAULT 'pix' NOT NULL,
	`status` text DEFAULT 'pending_freelancer' NOT NULL,
	`marked_paid_by_restaurant_at` integer,
	`confirmed_by_freelancer_at` integer,
	`disputed_at` integer,
	`dispute_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`shift_id` text NOT NULL,
	`reviewer_id` text NOT NULL,
	`reviewee_id` text NOT NULL,
	`reviewer_type` text NOT NULL,
	`rating` integer NOT NULL,
	`comment` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reviews_shift_reviewer_uniq` ON `reviews` (`shift_id`,`reviewer_id`);--> statement-breakpoint
CREATE TABLE `shift_events` (
	`id` text PRIMARY KEY NOT NULL,
	`shift_id` text NOT NULL,
	`freelancer_id` text NOT NULL,
	`type` text NOT NULL,
	`at` integer NOT NULL,
	`lat` integer,
	`lng` integer,
	`photo_url` text,
	`notes` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_freelancers` (
	`id` text PRIMARY KEY NOT NULL,
	`auth_user_id` text,
	`name` text NOT NULL,
	`cpf` text,
	`phone` text,
	`city` text,
	`neighborhood` text,
	`bio` text,
	`avatar_url` text,
	`rating` integer DEFAULT 0 NOT NULL,
	`reliability` integer DEFAULT 100 NOT NULL,
	`roles` text,
	`badges` text,
	`shifts_completed` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_freelancers`("id", "name", "rating", "reliability", "created_at", "updated_at")
SELECT "id", "name", "rating", "reliability", "created_at", "created_at" FROM `freelancers`;--> statement-breakpoint
DROP TABLE `freelancers`;--> statement-breakpoint
ALTER TABLE `__new_freelancers` RENAME TO `freelancers`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `auth_user_id` text;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `legal_name` text;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `cnpj` text;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `neighborhood` text;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `description` text;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `avatar_url` text;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `cover_url` text;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `phone` text;--> statement-breakpoint
ALTER TABLE `restaurants` ADD `updated_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `shifts` ADD `description` text;--> statement-breakpoint
ALTER TABLE `shifts` ADD `role` text DEFAULT 'Salão' NOT NULL;--> statement-breakpoint
ALTER TABLE `shifts` ADD `address` text;--> statement-breakpoint
ALTER TABLE `shifts` ADD `pay_rate_cents` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `shifts` ADD `bonus_cents` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `shifts` ADD `requirements` text;--> statement-breakpoint
ALTER TABLE `shifts` ADD `dress_code` text;--> statement-breakpoint
ALTER TABLE `shifts` ADD `updated_at` integer DEFAULT 0 NOT NULL;