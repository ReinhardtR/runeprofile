import { Schema, Tuple } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountType } from "@runeprofile/domain/Account";
import { Activity } from "@runeprofile/domain/Activity";
import {
  ClanMember,
  ClanMoment,
  ClanPage,
  ClanRank,
} from "@runeprofile/domain/Clan";
import { NamePerks } from "@runeprofile/domain/Perks";

import { CachePolicy } from "../CachePolicy.ts";
import { ActivityTypes, isStorable, pageFields, pageQuery } from "../Paging.ts";
import { InvalidCursor, withCode } from "./Errors.ts";

export const ClanName = Schema.Trim.check(
  Schema.isMinLength(1),
  Schema.isMaxLength(12),
  isStorable,
);

const params = { name: ClanName };

export const Member = Schema.Struct({
  ...ClanMember.fields,
  clan: Schema.Struct({ name: Schema.String, ...ClanRank.fields }),
});
export interface Member extends Schema.Schema.Type<typeof Member> {}

export const Clan = Schema.Struct({
  name: Schema.String,
  /** Of everyone, not only this page. */
  total: Schema.Finite,
  members: Schema.Array(Member),
  page: Schema.NullOr(ClanPage),
  ...pageFields("members"),
});

export const ClanActivity = Activity.mapMembers(
  Tuple.map(
    Schema.fieldsAssign({
      id: Schema.String,
      createdAt: Schema.String,
      /** Of a valuable drop. The list of names is too big for the browser. */
      itemName: Schema.optionalKey(Schema.String),
      account: Schema.Struct({
        username: Schema.String,
        accountType: AccountType,
        clanRank: Schema.NullOr(Schema.Finite),
        clanIcon: Schema.NullOr(Schema.Finite),
        perks: Schema.NullOr(NamePerks),
      }),
    }),
  ),
);
export type ClanActivity = typeof ClanActivity.Type;

export class ClansGroup extends HttpApiGroup.make("clans").add(
  HttpApiEndpoint.get("get", "/clans/:name", {
    params,
    query: pageQuery({ max: 100, default: 10 }),
    success: Clan,
    error: withCode(InvalidCursor),
  }),
  HttpApiEndpoint.get("members", "/clans/:name/members", {
    params,
    success: Schema.Struct({ members: Schema.Array(Member) }),
  }).annotate(CachePolicy, {
    cache: "clan-members",
    control: "public, max-age=0, s-maxage=600",
  }),
  HttpApiEndpoint.get("moments", "/clans/:name/moments", {
    params,
    success: Schema.Struct({ moments: Schema.Array(ClanMoment) }),
    // KV can lag a minute behind a refresh. Without this, every visitor in that
    // minute would start another one.
  }).annotate(CachePolicy, {
    cache: "clan-moments",
    control: "public, max-age=0, s-maxage=60",
  }),
  HttpApiEndpoint.get("activities", "/clans/:name/activities", {
    params,
    query: {
      ...pageQuery({ max: 100, default: 10 }),
      activityTypes: Schema.optionalKey(ActivityTypes),
    },
    success: Schema.Struct({
      activities: Schema.Array(ClanActivity),
      ...pageFields("activities"),
    }),
    error: withCode(InvalidCursor),
  }).annotate(CachePolicy, {
    cache: "clan-activities",
    control: "public, max-age=0, s-maxage=600",
  }),
) {}
