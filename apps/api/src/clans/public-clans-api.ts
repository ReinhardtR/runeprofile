import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";

import { CachePolicy } from "@runeprofile/contract/cache-policy";
import { isStorable, pageFields } from "@runeprofile/contract/paging";
import { AccountType } from "@runeprofile/domain/account";
import { ClanLinks } from "@runeprofile/domain/clan";

import {
  MemberActivity,
  activitiesDetails,
  activitiesPage,
  activitiesQuery,
} from "../activities/public-activities.ts";
import { details, page } from "../public/documentation.ts";
import { lookupErrors } from "../public/errors.ts";
import { publicPageQuery } from "../public/released-cursors.ts";

const params = {
  name: Schema.String.check(
    Schema.isMinLength(1),
    Schema.isMaxLength(100),
    isStorable,
  ).annotate({ description: "The clan name", examples: ["The Pax"] }),
};

const error = lookupErrors("Clan not found");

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
}).annotate({ identifier: "ClanResponse", description: "Clan information" });

const item = {
  id: Schema.Finite,
  name: Schema.NullOr(Schema.String),
};
const Item = Schema.Struct(item).annotate({ identifier: "ClanHighlightItem" });

export const ClanHighlight = Schema.Union(
  [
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
  ],
  { mode: "oneOf" },
)
  .annotate({ identifier: "ClanHighlight" })
  .pipe(Schema.toTaggedUnion("kind"));
export type ClanHighlight = typeof ClanHighlight.Type;

const membersLimit = { of: "members", max: 100, default: 50 };

export class PublicClansGroup extends HttpApiGroup.make("clans")
  .add(
    HttpApiEndpoint.get("get", "/clans/:name", {
      params,
      query: publicPageQuery(membersLimit),
      success: Clan,
      error,
    })
      .annotateMerge(
        OpenApi.annotations({
          summary: "Information",
          description: "Returns clan details and a paginated member list.",
        }),
      )
      .annotateMerge(details({ parameters: page(membersLimit) })),
    HttpApiEndpoint.get("highlights", "/clans/:name/highlights", {
      params,
      success: Schema.Struct({ data: Schema.Array(ClanHighlight) }).annotate({
        identifier: "ClanHighlightsResponse",
        description: "Clan highlights",
      }),
      error,
    }).annotateMerge(
      OpenApi.annotations({
        summary: "Highlights",
        description:
          "Returns the clan's standouts of the last 7 days: the biggest drop, the rarest drop, the newest pet, and who made the most money and got the most collection log items. Kinds nobody qualifies for are left out. Can be up to an hour old.",
      }),
    ),
    HttpApiEndpoint.get("activities", "/clans/:name/activities", {
      params,
      query: activitiesQuery,
      success: activitiesPage(MemberActivity).annotate({
        identifier: "ClanActivitiesResponse",
        description: "Clan activity feed",
      }),
      error,
    })
      .annotateMerge(
        OpenApi.annotations({
          summary: "Activity feed",
          description: "Returns a paginated feed of recent clan activities.",
        }),
      )
      .annotateMerge(activitiesDetails),
  )
  .annotateEndpoints(CachePolicy, {
    cache: "v1-api",
    control: "public, max-age=60",
  })
  .annotateMerge(OpenApi.annotations({ title: "Clans" })) {}
