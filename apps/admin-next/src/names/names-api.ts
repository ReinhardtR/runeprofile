import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { Query } from "effect/ui";

import { NameCheck } from "@runeprofile/contract/admin-rpc";
import { AccountId, StoredAccountType } from "@runeprofile/domain/account";

import { WantedName } from "../accounts/account.ts";
import { NotDone } from "../api/not-done.ts";
import { Timestamp } from "../api/timestamp.ts";

export const NamesTag = Query.Tag("names");

/** Someone who plays with a name that another account has here. */
export const NameClaim = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  accountType: StoredAccountType,
  /** When they last synced. */
  updatedAt: Timestamp,
  wantedName: WantedName,
});
export interface NameClaim extends Schema.Schema.Type<typeof NameClaim> {}

export class NamesApi extends HttpApiGroup.make("names")
  .add(
    /** Free names first, then those of who is gone the longest. */
    HttpApiEndpoint.get("list", "/", { success: Schema.Array(NameClaim) }),
    /** Whose XP the game's hiscores have for the name that someone wants. */
    HttpApiEndpoint.post("check", "/check", {
      payload: Schema.Struct({ accountId: AccountId }),
      success: NameCheck,
      error: NotDone,
    }),
  )
  .prefix("/names") {}
