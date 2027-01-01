import { Schema, Struct } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountId, StoredAccountType } from "@runeprofile/domain/account";

import { SavedActivity } from "../activities/activities-api.ts";
import { Timestamp } from "../api/timestamp.ts";

/** How far back the search looks. */
export const RECENT_DAYS = 30;

export const DuplicatesAccount = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  bannedName: Schema.NullOr(Schema.String),
  accountType: StoredAccountType,
  /** All but the oldest of the same. */
  extra: Schema.Array(
    SavedActivity.mapFields(Struct.pick(["id", "type", "data"])),
  ),
  /** When they last did something that is there twice. */
  latestAt: Timestamp,
});
export interface DuplicatesAccount extends Schema.Schema.Type<
  typeof DuplicatesAccount
> {}

export const SearchStep = Schema.Struct({
  found: Schema.Array(DuplicatesAccount),
  /** How many players this step went past. */
  looked: Schema.Finite,
  /** How many there are, about. Only with the first step. */
  total: Schema.NullOr(Schema.Finite),
  /** Where the next step starts. Null when this was the last one. */
  next: Schema.NullOr(AccountId),
});
export interface SearchStep extends Schema.Schema.Type<typeof SearchStep> {}

export class DuplicatesApi extends HttpApiGroup.make("duplicates")
  .add(
    /**
     * Who of the next players did the same thing more than once lately. A few
     * at a time, as all of them take minutes. Drops of the same worth don't
     * count: those do happen twice.
     */
    HttpApiEndpoint.post("search", "/search", {
      payload: Schema.Struct({ after: Schema.NullOr(AccountId) }),
      success: SearchStep,
    }),
    /** Newest first, with all that tells which ones can't be true. */
    HttpApiEndpoint.post("list", "/list", {
      payload: Schema.Struct({ accountId: AccountId }),
      success: Schema.Array(SavedActivity),
    }),
  )
  .prefix("/duplicates") {}
