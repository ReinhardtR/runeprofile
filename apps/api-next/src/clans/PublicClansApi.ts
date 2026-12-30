import { Schema, Tuple } from "effect";
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";

import { CachePolicy } from "@runeprofile/contract/CachePolicy";
import {
  ActivityTypes,
  pageFields,
  pageQuery,
} from "@runeprofile/contract/Paging";
import { AccountType } from "@runeprofile/domain/Account";
import { Activity } from "@runeprofile/domain/Activity";
import { ClanLinks } from "@runeprofile/domain/Clan";

import { activityFilters, page, parameters } from "../public/Documentation.ts";
import { BadRequest, NotFound, withCode } from "../public/Errors.ts";

const params = {
  name: Schema.String.check(
    Schema.isMinLength(1),
    Schema.isMaxLength(100),
  ).annotate({ description: "The clan name", examples: ["The Pax"] }),
};

const errors = [withCode(BadRequest), withCode(NotFound)] as const;

export const ClanMember = Schema.Struct({
  username: Schema.String,
  accountType: AccountType,
  clan: Schema.Struct({
    rank: Schema.Finite.annotate({
      description: "Member's numeric rank within the clan",
    }),
    icon: Schema.Finite.annotate({ description: "Clan rank icon ID" }),
    title: Schema.String.annotate({ description: "Member's clan rank title" }),
  }),
}).annotate({ identifier: "ClanMember" });
export interface ClanMember extends Schema.Schema.Type<typeof ClanMember> {}

const Url = Schema.String.annotate({ format: "uri" });

export const Clan = Schema.Struct({
  name: Schema.String,
  total: Schema.Finite.annotate({
    description: "Total number of tracked members in the clan",
  }),
  page: Schema.NullOr(
    Schema.Struct({
      logoUrl: Schema.NullOr(Url),
      bannerUrl: Schema.NullOr(Url),
      links: ClanLinks,
    }),
  ).annotate({
    description:
      "What the clan put on its page. Null when it has no approved page. Picture URLs change when the picture does.",
  }),
  members: Schema.Array(ClanMember),
  ...pageFields("members"),
}).annotate({ identifier: "ClanResponse" });

const item = {
  id: Schema.Finite,
  name: Schema.NullOr(Schema.String),
};
const Item = Schema.Struct(item).annotate({ identifier: "ClanHighlightItem" });

export const ClanHighlight = Schema.Union([
  Schema.Struct({
    kind: Schema.tag("biggest_drop"),
    member: ClanMember,
    item: Item,
    value: Schema.Finite.annotate({ description: "Value in gold pieces" }),
  }),
  Schema.Struct({
    kind: Schema.tag("rarest_drop"),
    member: ClanMember,
    item: Item,
    oneIn: Schema.Finite.annotate({
      description: "The drop chance was 1 in this number, at its best source",
    }),
  }),
  Schema.Struct({
    kind: Schema.tag("new_pet"),
    member: ClanMember,
    item: Item,
  }),
  Schema.Struct({
    kind: Schema.tag("most_money"),
    member: ClanMember,
    totalValue: Schema.Finite.annotate({
      description: "Value of all their valuable drops in gold pieces",
    }),
    drops: Schema.Array(
      Schema.Struct({ ...item, value: Schema.Finite }),
    ).annotate({ description: "Highest value first" }),
  }),
  Schema.Struct({
    kind: Schema.tag("most_log_slots"),
    member: ClanMember,
    items: Schema.Array(Item).annotate({
      description: "The new collection log items, rarest first",
    }),
  }),
])
  .annotate({ identifier: "ClanHighlight" })
  .pipe(Schema.toTaggedUnion("kind"));
export type ClanHighlight = typeof ClanHighlight.Type;

/** An activity in a feed of more than one player. */
export const MemberActivity = Activity.mapMembers(
  Tuple.map(
    Schema.fieldsAssign({
      enriched: Schema.optional(
        Schema.Record(Schema.String, Schema.String),
      ).annotate({
        description:
          "Human-readable resolved names for IDs in data (e.g. itemName, questName, tierName)",
        examples: [{ itemName: "Twisted bow" }],
      }),
      createdAt: Schema.String.annotate({ format: "date-time" }),
      account: Schema.Struct({
        username: Schema.String,
        accountType: AccountType,
      }),
    }),
  ),
);
export type MemberActivity = typeof MemberActivity.Type;

const membersLimit = { of: "members", max: 100, default: 50 };
const activitiesLimit = { of: "activities", max: 50, default: 20 };

export class PublicClansGroup extends HttpApiGroup.make("clans")
  .add(
    HttpApiEndpoint.get("get", "/clans/:name", {
      params,
      query: pageQuery(membersLimit),
      success: Clan,
      error: errors,
    })
      .annotateMerge(
        OpenApi.annotations({
          summary: "Information",
          description: "Returns clan details and a paginated member list.",
        }),
      )
      .annotateMerge(parameters(page(membersLimit))),
    HttpApiEndpoint.get("activities", "/clans/:name/activities", {
      params,
      query: {
        ...pageQuery(activitiesLimit),
        activityTypes: Schema.optionalKey(ActivityTypes),
        from: Schema.optionalKey(Schema.DateTimeUtcFromString),
        to: Schema.optionalKey(Schema.DateTimeUtcFromString),
      },
      success: Schema.Struct({
        activities: Schema.Array(MemberActivity),
        ...pageFields("activities"),
      }).annotate({ identifier: "ClanActivitiesResponse" }),
      error: errors,
    })
      .annotateMerge(
        OpenApi.annotations({
          summary: "Activity feed",
          description: "Returns a paginated feed of recent clan activities.",
        }),
      )
      .annotateMerge(
        parameters({ ...page(activitiesLimit), ...activityFilters }),
      ),
    HttpApiEndpoint.get("highlights", "/clans/:name/highlights", {
      params,
      success: Schema.Struct({ data: Schema.Array(ClanHighlight) }).annotate({
        identifier: "ClanHighlightsResponse",
      }),
      error: withCode(NotFound),
    }).annotateMerge(
      OpenApi.annotations({
        summary: "Highlights",
        description:
          "Returns the clan's standouts of the last 7 days: the biggest drop, the rarest drop, the newest pet, and who made the most money and got the most collection log items. Kinds nobody qualifies for are left out. Can be up to an hour old.",
      }),
    ),
  )
  .annotateEndpoints(CachePolicy, {
    cache: "v1-api",
    control: "public, max-age=60",
  })
  .annotateMerge(OpenApi.annotations({ title: "Clans" })) {}
