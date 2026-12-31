import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { Query } from "effect/ui";

import { NewBan } from "@runeprofile/contract/admin-rpc";
import { AccountId } from "@runeprofile/domain/account";
import { BanReason, FakeSign } from "@runeprofile/domain/bans";

import { MaybeDone } from "../api/maybe-done.ts";
import { NotDone } from "../api/not-done.ts";
import { Timestamp } from "../api/timestamp.ts";

export const BansTag = Query.Tag("bans");

export const Ban = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  reason: BanReason,
  note: Schema.NullOr(Schema.String),
  isAutomatic: Schema.Boolean,
  createdAt: Timestamp,
  /** The placeholder that their profile has now. Null without a profile. */
  hiddenAs: Schema.NullOr(Schema.String),
});
export interface Ban extends Schema.Schema.Type<typeof Ban> {}

/** A new profile that wasn't made, because its data can't be real. */
export const RefusedProfile = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  sign: Schema.NullOr(FakeSign),
  isOnHiscores: Schema.Boolean,
  /** On how many it was refused. */
  days: Schema.Finite,
  isAllowed: Schema.Boolean,
  lastRefusedAt: Timestamp,
});
export interface RefusedProfile extends Schema.Schema.Type<
  typeof RefusedProfile
> {}

const success = HttpApiSchema.NoContent;

export class BansApi extends HttpApiGroup.make("bans")
  .add(
    /** Newest first. */
    HttpApiEndpoint.get("list", "/", { success: Schema.Array(Ban) }),
    HttpApiEndpoint.post("ban", "/ban", {
      payload: NewBan,
      success,
      error: [NotDone, MaybeDone],
    }),
    HttpApiEndpoint.post("unban", "/unban", {
      payload: Schema.Struct({ accountId: AccountId }),
      success,
      error: NotDone,
    }),
    HttpApiEndpoint.get("listRefused", "/refused", {
      success: Schema.Array(RefusedProfile),
    }),
    HttpApiEndpoint.post("setAllowed", "/refused/set-allowed", {
      payload: Schema.Struct({
        accountId: AccountId,
        isAllowed: Schema.Boolean,
      }),
      success,
      error: NotDone,
    }),
  )
  .prefix("/bans") {}
