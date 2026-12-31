-- Dropping these locks `accounts` too, as they point at it. Rather fail than let
-- syncs wait: it can just run again.
SET LOCAL lock_timeout = '2s';--> statement-breakpoint
DROP TABLE "achievement_diary_tiers", "items", "quests", "skills";--> statement-breakpoint
ALTER TABLE "accounts" DROP COLUMN "banned";
