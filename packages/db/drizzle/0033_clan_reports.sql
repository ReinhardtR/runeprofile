-- The foreign key waits for running writes to "accounts", and every sync waits
-- behind it. Better to fail quickly and try again.
SET LOCAL lock_timeout = '2s';--> statement-breakpoint
CREATE TABLE "clan_reports" (
	"account_id" text NOT NULL,
	"clan_name" text NOT NULL,
	"joined_on" date,
	"owner_name" text,
	"first_reported_at" timestamp DEFAULT now() NOT NULL,
	"reported_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "clan_reports_account_id_clan_name_pk" PRIMARY KEY("account_id","clan_name")
);
--> statement-breakpoint
ALTER TABLE "clan_reports" ADD CONSTRAINT "clan_reports_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;