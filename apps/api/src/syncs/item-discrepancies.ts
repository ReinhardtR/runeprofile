import { Effect, Schema } from "effect";

import type { AccountId } from "@runeprofile/domain/account";

import type { Kv } from "../platform/kv.ts";

/** For the admin site, which shows whose log doesn't match. */
export const Discrepancy = Schema.Struct({
  accountId: Schema.String,
  username: Schema.String,
  items: Schema.Array(
    Schema.Struct({
      itemId: Schema.Finite,
      realQuantity: Schema.Finite,
      storedQuantity: Schema.Finite,
    }),
  ),
  detectedAt: Schema.String,
  inputItemCount: Schema.Finite,
  storedItemCount: Schema.Finite,
});

export const discrepancyKey = (id: AccountId) => `item-discrepancy:${id}`;

export const forgetDiscrepancy = (kv: Kv["Service"], id: AccountId) =>
  Effect.ignoreCause(kv.remove(discrepancyKey(id)), {
    log: "Error",
    message: "Forgetting an item discrepancy failed",
  });
