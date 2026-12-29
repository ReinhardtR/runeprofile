-- The foreign key waits for running writes to "accounts", and every sync waits
-- behind it. Better to fail quickly and try again.
SET LOCAL lock_timeout = '2s';--> statement-breakpoint
CREATE TABLE "player_skills" (
	"account_id" text PRIMARY KEY NOT NULL,
	"xp" integer[] NOT NULL
);
--> statement-breakpoint
ALTER TABLE "player_skills" ADD CONSTRAINT "player_skills_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;
