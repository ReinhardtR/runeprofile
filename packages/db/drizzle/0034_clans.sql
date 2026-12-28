-- Syncs wait for whatever locks "accounts", so that comes last.
-- Better to fail quickly and try again than to have them wait behind us.
SET LOCAL lock_timeout = '2s';--> statement-breakpoint
CREATE TABLE "clan_claims" (
	"account_id" text NOT NULL,
	"clan_id" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "clan_claims_account_id_clan_id_pk" PRIMARY KEY("account_id","clan_id")
);
--> statement-breakpoint
CREATE TABLE "clan_looks" (
	"clan_id" integer PRIMARY KEY NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"logo" text,
	"banner" text,
	"links" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sponsor_id" text,
	"patreon_user_id" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clan_name_changes" (
	"clan_id" integer NOT NULL,
	"old_name" text NOT NULL,
	"new_name" text NOT NULL,
	"changed_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "clan_name_changes_clan_id_changed_at_pk" PRIMARY KEY("clan_id","changed_at")
);
--> statement-breakpoint
CREATE TABLE "clan_staff" (
	"account_id" text PRIMARY KEY NOT NULL,
	"clan_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clans" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "clans_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"owner_id" text,
	"claimed_at" timestamp,
	"blocked_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clan_claims" ADD CONSTRAINT "clan_claims_clan_id_clans_id_fk" FOREIGN KEY ("clan_id") REFERENCES "public"."clans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clan_looks" ADD CONSTRAINT "clan_looks_clan_id_clans_id_fk" FOREIGN KEY ("clan_id") REFERENCES "public"."clans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clan_name_changes" ADD CONSTRAINT "clan_name_changes_clan_id_clans_id_fk" FOREIGN KEY ("clan_id") REFERENCES "public"."clans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clan_staff" ADD CONSTRAINT "clan_staff_clan_id_clans_id_fk" FOREIGN KEY ("clan_id") REFERENCES "public"."clans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clan_claims_clan_id_index" ON "clan_claims" USING btree ("clan_id");--> statement-breakpoint
CREATE UNIQUE INDEX "clan_looks_patreon_user_id_index" ON "clan_looks" USING btree ("patreon_user_id");--> statement-breakpoint
CREATE INDEX "clan_looks_sponsor_id_index" ON "clan_looks" USING btree ("sponsor_id");--> statement-breakpoint
CREATE INDEX "clan_staff_clan_id_index" ON "clan_staff" USING btree ("clan_id");--> statement-breakpoint
CREATE UNIQUE INDEX "clans_name_unique_index" ON "clans" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "clans_owner_id_unique_index" ON "clans" USING btree ("owner_id");--> statement-breakpoint
-- Clans with a page, or someone an admin let change it.
INSERT INTO "clans" ("name")
SELECT DISTINCT ON (lower("name")) "name" FROM (
	SELECT "clan_name" AS "name" FROM "clan_pages"
	UNION ALL
	SELECT a."clan_name" FROM "supporters" s JOIN "accounts" a ON a."id" = s."account_id"
	WHERE s."is_clan_editor" AND a."clan_name" IS NOT NULL
) n ORDER BY lower("name"), "name";--> statement-breakpoint
-- An owner whose page an admin approved doesn't have to claim the clan.
UPDATE "clans" c SET "owner_id" = a."id", "claimed_at" = now()
FROM "clan_pages" p JOIN "accounts" a ON a."id" = p."account_id"
WHERE p."status" = 'approved' AND lower(p."clan_name") = lower(c."name")
	AND a."clan_rank" = 126 AND lower(a."clan_name") = lower(c."name");--> statement-breakpoint
-- Who an admin let change it becomes staff: of the clan their page is for. Owners
-- don't need it, and would keep it when they hand the clan over.
INSERT INTO "clan_staff" ("account_id", "clan_id")
SELECT a."id", c."id" FROM "supporters" s
JOIN "accounts" a ON a."id" = s."account_id"
LEFT JOIN "clan_pages" p ON p."account_id" = a."id"
JOIN "clans" c ON lower(c."name") = lower(coalesce(p."clan_name", a."clan_name"))
WHERE s."is_clan_editor" AND c."owner_id" IS DISTINCT FROM a."id";--> statement-breakpoint
-- One page for each clan. First those that show or would once approved, and one that
-- was turned down only when there is no other: that was about who made it.
INSERT INTO "clan_looks" ("clan_id", "status", "logo", "banner", "links", "sponsor_id", "patreon_user_id", "updated_at", "created_at")
SELECT DISTINCT ON (c."id") c."id", p."status", p."logo", p."banner", p."links", p."account_id",
	CASE WHEN s."has_patreon_clan_page" THEN s."patreon_user_id" END, p."updated_at", p."created_at"
FROM "clan_pages" p JOIN "clans" c ON lower(c."name") = lower(p."clan_name")
JOIN "accounts" a ON a."id" = p."account_id"
LEFT JOIN "supporters" s ON s."account_id" = p."account_id"
ORDER BY c."id", p."status" <> 'blocked' DESC,
	coalesce(lower(a."clan_name") = lower(c."name") AND NOT a."banned" AND (s."has_free_clan_perks" OR (s."patreon_tier" = 'clan' AND s."has_patreon_clan_page")), false) DESC,
	p."status" = 'approved' DESC, p."updated_at" DESC;--> statement-breakpoint
ALTER TABLE "clan_claims" ADD CONSTRAINT "clan_claims_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clan_looks" ADD CONSTRAINT "clan_looks_sponsor_id_accounts_id_fk" FOREIGN KEY ("sponsor_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clan_staff" ADD CONSTRAINT "clan_staff_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clans" ADD CONSTRAINT "clans_owner_id_accounts_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."accounts"("id") ON DELETE set null ON UPDATE no action;
