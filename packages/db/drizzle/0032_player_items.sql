-- The foreign key waits for running writes to "accounts", and every sync waits
-- behind it. Better to fail quickly and try again.
SET LOCAL lock_timeout = '2s';--> statement-breakpoint
CREATE TABLE "player_items" (
	"account_id" text PRIMARY KEY NOT NULL,
	"ids" integer[] NOT NULL,
	"quantities" integer[] NOT NULL,
	"logged_at" timestamp[] NOT NULL,
	CONSTRAINT "player_items_same_length" CHECK (cardinality("player_items"."ids") = cardinality("player_items"."quantities") and cardinality("player_items"."ids") = cardinality("player_items"."logged_at"))
);
--> statement-breakpoint
ALTER TABLE "player_items" ADD CONSTRAINT "player_items_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;