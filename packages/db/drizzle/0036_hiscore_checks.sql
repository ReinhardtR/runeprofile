CREATE TABLE "hiscore_checks" (
	"account_id" text PRIMARY KEY NOT NULL,
	"next_check_at" timestamp,
	"checked_at" timestamp,
	"confirmed_at" timestamp,
	"gained_at" timestamp,
	"wait_days" smallint,
	"misses" smallint DEFAULT 0 NOT NULL,
	"raised_from" date,
	"activity_ids" text[] DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hiscore_checks" ADD CONSTRAINT "hiscore_checks_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hiscore_checks_next_check_at_index" ON "hiscore_checks" USING btree ("next_check_at") WHERE "hiscore_checks"."next_check_at" is not null;