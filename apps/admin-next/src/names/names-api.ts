import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { Query } from "effect/ui";

import { AccountId } from "@runeprofile/domain/account";

import { WantedName } from "../accounts/account.ts";

export const NamesTag = Query.Tag("names");

/** How many names are given at once, as each moves files too. */
export const NAMES_PER_BATCH = 25;

/** Someone who plays with a name that another account has here. */
export const NameClaim = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  wantedName: WantedName,
});
export interface NameClaim extends Schema.Schema.Type<typeof NameClaim> {}

export const GivenNames = Schema.Struct({
  given: Schema.Array(
    Schema.Struct({ username: Schema.String, name: Schema.String }),
  ),
  failed: Schema.Array(
    Schema.Struct({
      username: Schema.String,
      name: Schema.String,
      reason: Schema.String,
    }),
  ),
});
export interface GivenNames extends Schema.Schema.Type<typeof GivenNames> {}

export class NamesApi extends HttpApiGroup.make("names")
  .add(
    HttpApiEndpoint.get("list", "/", { success: Schema.Array(NameClaim) }),
    /** Those whose holder hasn't synced for long, one batch at a time. */
    HttpApiEndpoint.post("giveStale", "/give-stale", { success: GivenNames }),
  )
  .prefix("/names") {}
