-- Dropping these locks `accounts` too, as they point at it. Rather fail than let
-- syncs wait: it can just run again.
SET LOCAL lock_timeout = '2s';--> statement-breakpoint
-- If the connection is lost halfway, the lock on accounts would stay.
SET LOCAL idle_in_transaction_session_timeout = '3s';--> statement-breakpoint
-- First, as deleting a player locks in this order too.
LOCK TABLE "accounts" IN ACCESS EXCLUSIVE MODE;--> statement-breakpoint
DROP TABLE "achievement_diary_tiers", "items", "quests", "skills";--> statement-breakpoint
ALTER TABLE "accounts" DROP COLUMN "banned";
