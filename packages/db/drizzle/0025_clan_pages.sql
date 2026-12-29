CREATE TABLE "clan_pages" (
	"account_id" text PRIMARY KEY NOT NULL,
	"clan_name" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"logo" text,
	"banner" text,
	"links" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "supporters" ADD COLUMN "has_free_clan_perks" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "clan_pages" ADD CONSTRAINT "clan_pages_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "clan_pages_approved_clan_name_unique_index" ON "clan_pages" USING btree (lower("clan_name")) WHERE "clan_pages"."status" = 'approved';