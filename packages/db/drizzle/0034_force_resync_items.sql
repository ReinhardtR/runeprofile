-- Waits for running writes to "accounts", and every sync waits behind it.
-- Better to fail quickly and try again.
SET LOCAL lock_timeout = '2s';--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "force_resync_items" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "accounts" SET "force_resync_items" = true WHERE "force_resync";
