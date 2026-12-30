import { Effect, Option, Schema, Tuple } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountType } from "@runeprofile/domain/Account";
import { Activity } from "@runeprofile/domain/Activity";
import { NamePerks } from "@runeprofile/domain/Perks";

import { CachePolicy } from "../CachePolicy.ts";
import { isStorable } from "../Paging.ts";
import { AccountNotFound, withCode } from "./Errors.ts";
import { PlayerClan } from "./Profiles.ts";

const params = { name: Schema.String.check(isStorable) };

const player = {
  username: Schema.String,
  accountType: AccountType,
  perks: Schema.NullOr(NamePerks),
};

export const GroupMember = Schema.Struct({
  ...player,
  clan: Schema.NullOr(PlayerClan),
  defaultClogPage: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String,
  items: Schema.Array(
    Schema.Struct({
      id: Schema.Finite,
      name: Schema.String,
      quantity: Schema.Finite,
    }),
  ),
});
export interface GroupMember extends Schema.Schema.Type<typeof GroupMember> {}

export const Group = Schema.Struct({
  groupName: Schema.String,
  members: Schema.Array(GroupMember),
});
export interface Group extends Schema.Schema.Type<typeof Group> {}

export const GroupActivity = Activity.mapMembers(
  Tuple.map(
    Schema.fieldsAssign({
      id: Schema.String,
      createdAt: Schema.String,
      /** Of a valuable drop. The list of names is too big for the browser. */
      itemName: Schema.optionalKey(Schema.String),
      account: Schema.Struct({
        ...player,
        clanName: Schema.NullOr(Schema.String),
        clanRank: Schema.NullOr(Schema.Finite),
        clanIcon: Schema.NullOr(Schema.Finite),
      }),
    }),
  ),
);
export type GroupActivity = typeof GroupActivity.Type;

const FIRST_PAGE = 1;

/** Anything strange is the first page. */
const PageNumber = Schema.Int.check(
  Schema.isBetween({ minimum: FIRST_PAGE, maximum: 1000 }),
).pipe(
  Schema.catchDecoding(() => Effect.succeed(Option.some(FIRST_PAGE))),
  Schema.withDecodingDefaultTypeKey(Effect.succeed(FIRST_PAGE)),
);

export class GroupsGroup extends HttpApiGroup.make("groups").add(
  HttpApiEndpoint.get("get", "/groups/:name", {
    params,
    success: Group,
    error: withCode(AccountNotFound),
  }).annotate(CachePolicy, {
    cache: "group",
    control: "public, max-age=0, s-maxage=60",
  }),
  HttpApiEndpoint.get("activities", "/groups/:name/activities", {
    params,
    query: { page: PageNumber },
    success: Schema.Struct({
      page: Schema.Finite,
      pageSize: Schema.Finite,
      /** On all pages. */
      total: Schema.Finite,
      activities: Schema.Array(GroupActivity),
    }),
  }).annotate(CachePolicy, {
    cache: "group-activities",
    control: "public, max-age=0, s-maxage=600",
  }),
) {}
