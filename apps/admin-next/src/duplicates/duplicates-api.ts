import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountId } from "@runeprofile/domain/account";
import { ActivityType } from "@runeprofile/domain/activity";

import { SavedActivity } from "../activities/activities-api.ts";

export const DuplicatesAccount = Schema.Struct({
  id: AccountId,
  username: Schema.String,
});
export interface DuplicatesAccount extends Schema.Schema.Type<
  typeof DuplicatesAccount
> {}

const types = Schema.NonEmptyArray(ActivityType);

export class DuplicatesApi extends HttpApiGroup.make("duplicates")
  .add(
    /** The first hundred who have the same activity more than once. */
    HttpApiEndpoint.post("find", "/find", {
      payload: Schema.Struct({ types }),
      success: Schema.Array(DuplicatesAccount),
    }),
    /** All of these types, and when they were maxed. Newest first. */
    HttpApiEndpoint.post("list", "/list", {
      payload: Schema.Struct({ accountId: AccountId, types }),
      success: Schema.Array(SavedActivity),
    }),
  )
  .prefix("/duplicates") {}
