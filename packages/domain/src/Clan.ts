import { Schema } from "effect";

import { AccountType } from "./Account.ts";
import { ModelPerks } from "./Perks.ts";

/** The rank that owns the clan in the game. */
export { CLAN_OWNER_RANK } from "@runeprofile/runescape/clan-page";

export const ClanRank = Schema.Struct({
  rank: Schema.Finite,
  icon: Schema.Finite,
  title: Schema.String,
});
export interface ClanRank extends Schema.Schema.Type<typeof ClanRank> {}

export const ClanMember = Schema.Struct({
  username: Schema.String,
  accountType: AccountType,
  perks: Schema.NullOr(ModelPerks),
  clan: ClanRank,
});
export interface ClanMember extends Schema.Schema.Type<typeof ClanMember> {}

export const ClanLinks = Schema.Struct({
  discord: Schema.optionalKey(Schema.String),
  website: Schema.optionalKey(Schema.String),
  youtube: Schema.optionalKey(Schema.String),
  twitch: Schema.optionalKey(Schema.String),
});
export interface ClanLinks extends Schema.Schema.Type<typeof ClanLinks> {}

/** What a clan supporter put on their clan's page. */
export const ClanPage = Schema.Struct({
  logo: Schema.NullOr(Schema.String),
  banner: Schema.NullOr(Schema.String),
  links: ClanLinks,
});
export interface ClanPage extends Schema.Schema.Type<typeof ClanPage> {}
