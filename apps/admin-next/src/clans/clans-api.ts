import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { StoredAccountType } from "@runeprofile/domain/account";
import { NamePerks } from "@runeprofile/domain/perks";

import { SearchFor } from "../api/search-for.ts";
import { Timestamp } from "../api/timestamp.ts";

export const FoundClan = Schema.Struct({
  name: Schema.String,
  memberCount: Schema.Finite,
});
export interface FoundClan extends Schema.Schema.Type<typeof FoundClan> {}

export const Member = Schema.Struct({
  username: Schema.String,
  accountType: StoredAccountType,
  perks: Schema.NullOr(NamePerks),
  clanRank: Schema.NullOr(Schema.Finite),
  clanIcon: Schema.NullOr(Schema.Finite),
  clanTitle: Schema.NullOr(Schema.String),
  updatedAt: Timestamp,
});
export interface Member extends Schema.Schema.Type<typeof Member> {}

export class ClansApi extends HttpApiGroup.make("clans")
  .add(
    /** By a part of the name. The biggest first, after an exact match. */
    HttpApiEndpoint.post("search", "/search", {
      payload: SearchFor,
      success: Schema.Array(FoundClan),
    }),
    /** Highest rank first. Empty for a clan that isn't there. */
    HttpApiEndpoint.post("listMembers", "/list-members", {
      payload: Schema.Struct({ name: Schema.String }),
      success: Schema.Array(Member),
    }),
  )
  .prefix("/clans") {}
