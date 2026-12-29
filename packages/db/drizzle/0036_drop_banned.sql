-- Run this once both workers stopped reading the column. Waits for running
-- writes to "accounts", and every sync waits behind it, so fail quickly.
SET LOCAL lock_timeout = '2s';--> statement-breakpoint
ALTER TABLE "accounts" DROP COLUMN "banned";
