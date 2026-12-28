-- Changing "accounts" waits for running queries, and every sync waits behind it.
-- Better to fail quickly and try again.
SET LOCAL lock_timeout = '2s';--> statement-breakpoint
CREATE TABLE "name_changes" (
	"account_id" text NOT NULL,
	"old_name" text NOT NULL,
	"new_name" text NOT NULL,
	"changed_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "name_changes_account_id_changed_at_pk" PRIMARY KEY("account_id","changed_at")
);
--> statement-breakpoint
CREATE TABLE "player_history" (
	"account_id" text NOT NULL,
	"month" date NOT NULL,
	"days" smallint[] NOT NULL,
	"metrics" smallint[] NOT NULL,
	"totals" integer[] NOT NULL,
	CONSTRAINT "player_history_account_id_month_pk" PRIMARY KEY("account_id","month")
);
--> statement-breakpoint
-- Keeps the arrays of players who play every day in the row. Postgres would
-- store them apart, which doubles the pages a clan's gains have to read.
ALTER TABLE "player_history" ALTER COLUMN "days" SET STORAGE MAIN, ALTER COLUMN "metrics" SET STORAGE MAIN, ALTER COLUMN "totals" SET STORAGE MAIN;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "reported_name" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "totals_day" date;--> statement-breakpoint
ALTER TABLE "name_changes" ADD CONSTRAINT "name_changes_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_history" ADD CONSTRAINT "player_history_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;