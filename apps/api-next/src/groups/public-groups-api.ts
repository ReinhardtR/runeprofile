import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";

import { CachePolicy } from "@runeprofile/contract/cache-policy";
import { isStorable } from "@runeprofile/contract/paging";
import { AccountType } from "@runeprofile/domain/account";

import {
  MemberActivity,
  activitiesDetails,
  activitiesPage,
  activitiesQuery,
} from "../activities/public-activities.ts";
import {
  ClanInfo,
  CollectionLogCount,
} from "../profiles/public-account-schemas.ts";
import { Timestamp } from "../public/documentation.ts";
import { lookupErrors } from "../public/errors.ts";

const params = {
  name: Schema.String.check(
    Schema.isMinLength(1),
    Schema.isMaxLength(100),
    isStorable,
  ).annotate({ description: "The Group Ironman group name" }),
};

const error = lookupErrors("Group not found");

export class PublicGroupsGroup extends HttpApiGroup.make("groups")
  .add(
    HttpApiEndpoint.get("get", "/groups/:name", {
      params,
      success: Schema.Struct({
        name: Schema.String,
        members: Schema.Array(
          Schema.Struct({
            username: Schema.String,
            accountType: AccountType,
            clan: Schema.NullOr(ClanInfo),
            collectionLog: CollectionLogCount,
            createdAt: Timestamp,
            updatedAt: Timestamp,
          }),
        ),
      }).annotate({
        identifier: "GroupResponse",
        description: "Group information",
      }),
      error,
    }).annotateMerge(
      OpenApi.annotations({
        summary: "Information",
        description: "Returns a Group Ironman group and its tracked members.",
      }),
    ),
    HttpApiEndpoint.get("collectionLog", "/groups/:name/collection-log", {
      params,
      success: Schema.Struct({
        obtained: Schema.Finite.annotate({
          description: "Number of unique items the group obtained together",
        }),
        total: CollectionLogCount.fields.total,
        items: Schema.Array(
          Schema.Struct({
            id: Schema.Finite,
            name: Schema.String,
            quantity: Schema.Finite.annotate({
              description: "How many the group obtained together",
            }),
            members: Schema.Array(
              Schema.Struct({
                username: Schema.String,
                quantity: Schema.Finite,
              }),
            ),
          }),
        ).annotate({ description: "The items at least one member obtained" }),
      }).annotate({
        identifier: "GroupCollectionLogResponse",
        description: "Group collection log",
      }),
      error,
    }).annotateMerge(
      OpenApi.annotations({
        summary: "Collection log",
        description:
          "Returns the collection log items the group obtained together, and who obtained them.",
      }),
    ),
    HttpApiEndpoint.get("activities", "/groups/:name/activities", {
      params,
      query: activitiesQuery,
      success: activitiesPage(MemberActivity).annotate({
        identifier: "GroupActivitiesResponse",
        description: "Group activity feed",
      }),
      error,
    })
      .annotateMerge(
        OpenApi.annotations({
          summary: "Activity feed",
          description:
            "Returns a paginated feed of the group's recent activities.",
        }),
      )
      .annotateMerge(activitiesDetails),
  )
  .annotateEndpoints(CachePolicy, {
    cache: "v1-api",
    control: "public, max-age=60",
  })
  .annotateMerge(OpenApi.annotations({ title: "Groups" })) {}
