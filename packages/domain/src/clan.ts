import { Schema } from "effect";

import { AccountType } from "./account.ts";
import { ModelPerks } from "./perks.ts";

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

/** Left out when we don't know it. */
const itemName = Schema.optionalKey(Schema.String);

/** A standout of the week. The item is the one to show. */
export const ClanMoment = Schema.Union([
  Schema.Struct({
    kind: Schema.tag("biggest_drop"),
    member: ClanMember,
    /** In gp. */
    value: Schema.Finite,
    itemId: Schema.Finite,
    itemName,
  }),
  Schema.Struct({
    kind: Schema.tag("rarest_drop"),
    member: ClanMember,
    /** The x in a chance of 1/x. */
    value: Schema.Finite,
    itemId: Schema.Finite,
    itemName,
  }),
  Schema.Struct({
    kind: Schema.tag("most_money"),
    member: ClanMember,
    /** Of all their drops, in gp. */
    value: Schema.Finite,
    dropCount: Schema.Finite,
    /** Highest value first. */
    drops: Schema.Array(
      Schema.Struct({
        itemId: Schema.Finite,
        itemName,
        value: Schema.Finite,
      }),
    ),
    itemId: Schema.Finite,
  }),
  Schema.Struct({
    kind: Schema.tag("new_pet"),
    member: ClanMember,
    itemId: Schema.Finite,
    itemName,
  }),
  Schema.Struct({
    kind: Schema.tag("most_log_slots"),
    member: ClanMember,
    value: Schema.Finite,
    itemId: Schema.Finite,
    /** Rarest first. */
    itemIds: Schema.Array(Schema.Finite),
  }),
]).pipe(Schema.toTaggedUnion("kind"));
export type ClanMoment = typeof ClanMoment.Type;
