import { Schema, Tuple } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountType } from "@runeprofile/domain/account";
import { Activity } from "@runeprofile/domain/activity";
import {
  ClanMember,
  ClanMoment,
  ClanPage,
  ClanRank,
} from "@runeprofile/domain/clan";
import { NamePerks } from "@runeprofile/domain/perks";

import { CachePolicy } from "../cache-policy.ts";
import { ActivityTypes, isStorable, pageFields, pageQuery } from "../paging.ts";
import { ClanNotFound, InvalidCursor, withCode } from "./errors.ts";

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

/** Who is in the clan in the game, but never made a profile. */
export const MembersWithoutProfile = Schema.Struct({
  /** When the game gave the list they are on. Null without a list. */
  takenAt: Schema.NullOr(Schema.String),
  /** Highest rank first. */
  members: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      icon: Schema.NullOr(Schema.Finite),
      title: Schema.NullOr(Schema.String),
    }),
  ),
});
export type MembersWithoutProfile = typeof MembersWithoutProfile.Type;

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
    error: [withCode(ClanNotFound), withCode(InvalidCursor)],
  }),
  HttpApiEndpoint.get("members", "/clans/:name/members", {
    params,
    success: Schema.Struct({ members: Schema.Array(Member) }),
  }).annotate(CachePolicy, {
    cache: "clan-members",
    control: "public, max-age=0, s-maxage=600",
  }),
  // Not cached: who makes a profile is off it at once.
  HttpApiEndpoint.get("withoutProfile", "/clans/:name/without-profile", {
    params,
    success: MembersWithoutProfile,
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
    cache: "clan-activities-v2",
    control: "public, max-age=0, s-maxage=600",
  }),
) {}
