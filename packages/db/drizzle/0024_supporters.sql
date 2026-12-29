CREATE TABLE "profile_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"account_id" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supporters" (
	"account_id" text PRIMARY KEY NOT NULL,
	"cosmetics" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"is_early_supporter" boolean DEFAULT false NOT NULL,
	"patreon_user_id" text,
	"patreon_tier" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profile_tokens" ADD CONSTRAINT "profile_tokens_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supporters" ADD CONSTRAINT "supporters_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "profile_tokens_account_id_index" ON "profile_tokens" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "profile_tokens_expires_at_index" ON "profile_tokens" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "supporters_patreon_user_id_unique_index" ON "supporters" USING btree ("patreon_user_id");