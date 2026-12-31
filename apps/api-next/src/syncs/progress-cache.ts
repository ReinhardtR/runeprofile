import { Effect, Schema } from "effect";

import { Timestamp } from "@runeprofile/database";
import type { AccountId } from "@runeprofile/domain/account";
import { Progress } from "@runeprofile/domain/progress";

import type { Kv } from "../platform/kv.ts";

/**
 * Everything a player has, to compare the next sync with. KV keeps it for a
 * day. It is right as long as the account has this name and `updatedAt`.
 */
export const CachedProgress = Schema.Struct({
  username: Schema.String,
  updatedAt: Timestamp.Timestamp,
  ...Progress.fields,
});
export interface CachedProgress extends Schema.Schema.Type<
  typeof CachedProgress
> {}

export const progressKey = (id: AccountId) => `diff:${id}`;

export const forgetProgress = (kv: Kv["Service"], id: AccountId) =>
  Effect.ignoreCause(kv.remove(progressKey(id)), {
    log: "Error",
    message: "Forgetting progress failed",
  });
