import { Effect, Record, Schema, Tuple } from "effect";

import {
  ActivityTypes,
  Time,
  pageFields,
  pageQuery,
} from "@runeprofile/contract/paging";
import type {
  AccountNotFound,
  InvalidCursor,
} from "@runeprofile/contract/site/errors";
import { AccountType } from "@runeprofile/domain/account";
import { Activity } from "@runeprofile/domain/activity";
import { namesInActivity } from "@runeprofile/domain/activity-names";

import type { Page } from "../paging/page.ts";
import {
  Timestamp,
  activityFilters,
  page,
  parameters,
} from "../public/documentation.ts";
import { invalidCursor, notFound } from "../public/errors.ts";

/** The feeds of the public API, which all take the same filters. */

const fields = {
  enriched: Schema.optional(
    Schema.Record(Schema.String, Schema.String),
  ).annotate({
    description:
      "Human-readable resolved names for IDs in data (e.g. itemName, questName, tierName)",
    examples: [{ itemName: "Twisted bow" }],
  }),
  createdAt: Timestamp,
};

/** In the feed of one player. */
export const PlayerActivity = Activity.mapMembers(
  Tuple.map(Schema.fieldsAssign(fields)),
);

/** In the feed of a clan or a group. */
export const MemberActivity = Activity.mapMembers(
  Tuple.map(
    Schema.fieldsAssign({
      ...fields,
      account: Schema.Struct({
        username: Schema.String,
        accountType: AccountType,
      }),
    }),
  ),
);

export const activitiesPage = <Item extends Schema.Constraint>(item: Item) =>
  Schema.Struct({
    activities: Schema.Array(item),
    ...pageFields("activities"),
  });

const limit = { of: "activities", max: 50, default: 20 };

export const activitiesQuery = {
  ...pageQuery(limit),
  activityTypes: Schema.optionalKey(ActivityTypes),
  from: Schema.optionalKey(Time),
  to: Schema.optionalKey(Time),
};
export const activitiesParameters = parameters({
  ...page(limit),
  ...activityFilters,
});

const enrich = (activity: Activity) => {
  const enriched = namesInActivity(activity);
  return Record.isEmptyRecord(enriched) ? activity : { ...activity, enriched };
};

interface Item {
  readonly createdAt: string;
  readonly activity: Activity;
}

export const toPlayerActivities = ({ rows, ...cursors }: Page<Item>) => ({
  activities: rows.map(({ activity, createdAt }) => ({
    ...enrich(activity),
    createdAt,
  })),
  ...cursors,
});

export const toMemberActivities = ({
  rows,
  ...cursors
}: Page<
  Item & { readonly account: (typeof MemberActivity.Type)["account"] }
>) => ({
  activities: rows.map(({ activity, createdAt, account }) => ({
    ...enrich(activity),
    createdAt,
    account,
  })),
  ...cursors,
});

export const toPublicFeedError = (who: string) =>
  Effect.mapError((error: InvalidCursor | AccountNotFound) =>
    error._tag === "InvalidCursor" ? invalidCursor() : notFound(who)(),
  );
