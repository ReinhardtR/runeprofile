import { Effect, Option, Schema, SchemaGetter, SchemaIssue } from "effect";

import {
  CLAN_LINKS,
  type ClanLinkKind,
  MAX_LINK_LENGTH,
  toUrl,
} from "@runeprofile/runescape/clan-page";

import { AccountType } from "./account.ts";
import { ModelPerks } from "./perks.ts";

/** The rank that owns the clan in the game. */
export { CLAN_OWNER_RANK } from "@runeprofile/runescape/clan-page";

/** What someone may do for their clan. Only the owner picks the staff. */
export const ClanRole = Schema.Literals(["owner", "staff"]);
export type ClanRole = typeof ClanRole.Type;

export const MAX_CLAN_STAFF = 20;

/** Of a claim that we have to look at. One that we approve is gone. */
export const ClanClaimStatus = Schema.Literals(["pending", "denied"]);
export type ClanClaimStatus = typeof ClanClaimStatus.Type;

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
  x: Schema.optionalKey(Schema.String),
});
export interface ClanLinks extends Schema.Schema.Type<typeof ClanLinks> {}

const problemOf = (url: string | null, kind: ClanLinkKind) => {
  // Special characters get longer in an address.
  if (url !== null && url.length > MAX_LINK_LENGTH) {
    return "This link is too long.";
  }
  const { label, example } = CLAN_LINKS[kind];
  return url === null ? `Not a ${label} link, like ${example}.` : null;
};

/** What someone typed, as a full address. Left out when that is nothing. */
const typed = (kind: ClanLinkKind) =>
  Schema.optionalKey(Schema.String).pipe(
    Schema.decodeTo(Schema.optionalKey(Schema.String), {
      decode: SchemaGetter.transformOptionalEffect((input, options) => {
        const text = Option.getOrElse(input, () => "").trim();
        if (text === "") return Effect.succeedNone;
        const url = toUrl(text, CLAN_LINKS[kind].allowed);
        const message = problemOf(url, kind);
        return message === null
          ? Effect.succeed(Option.fromNullOr(url))
          : Effect.fail(
              new SchemaIssue.InvalidValue({ message }, text, options),
            );
      }),
      encode: SchemaGetter.passthrough(),
    }),
  );

/** The links of a clan as someone typed them. */
export const TypedClanLinks = Schema.Struct({
  discord: typed("discord"),
  website: typed("website"),
  youtube: typed("youtube"),
  twitch: typed("twitch"),
  x: typed("x"),
});

export const ClanPageStatus = Schema.Literals([
  "pending",
  "approved",
  "blocked",
]);
export type ClanPageStatus = typeof ClanPageStatus.Type;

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
