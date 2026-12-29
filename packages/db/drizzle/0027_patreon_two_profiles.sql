DROP INDEX "supporters_patreon_user_id_unique_index";--> statement-breakpoint
ALTER TABLE "supporters" ADD COLUMN "has_patreon_clan_page" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "supporters_patreon_user_id_index" ON "supporters" USING btree ("patreon_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "supporters_patreon_clan_page_unique_index" ON "supporters" USING btree ("patreon_user_id") WHERE "supporters"."has_patreon_clan_page";--> statement-breakpoint
-- Until now a Patreon had one profile, so its clan page is the one it covers.
UPDATE "supporters" SET "has_patreon_clan_page" = true WHERE "patreon_user_id" IS NOT NULL AND "account_id" IN (SELECT "account_id" FROM "clan_pages");