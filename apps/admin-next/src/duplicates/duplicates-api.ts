import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountId, StoredAccountType } from "@runeprofile/domain/account";

import { SavedActivity } from "../activities/activities-api.ts";
import { Timestamp } from "../api/timestamp.ts";

/** How far back the front page looks. */
export const RECENT_DAYS = 30;

export const DuplicatesAccount = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  bannedName: Schema.NullOr(Schema.String),
  accountType: StoredAccountType,
  /** How many are there for no reason. */
  extra: Schema.Finite,
  /** When they last did something that is there twice. */
  latestAt: Timestamp,
});
export interface DuplicatesAccount extends Schema.Schema.Type<
  typeof DuplicatesAccount
> {}

export class DuplicatesApi extends HttpApiGroup.make("duplicates")
  .add(
    /**
     * The first hundred who did the same thing more than once. Drops of the
     * same worth don't count: those do happen twice.
     */
    HttpApiEndpoint.post("find", "/find", {
      payload: Schema.Struct({ isRecent: Schema.Boolean }),
      success: Schema.Array(DuplicatesAccount),
    }),
    /** Newest first, with all that tells which ones can't be true. */
    HttpApiEndpoint.post("list", "/list", {
      payload: Schema.Struct({ accountId: AccountId }),
      success: Schema.Array(SavedActivity),
    }),
  )
  .prefix("/duplicates") {}
