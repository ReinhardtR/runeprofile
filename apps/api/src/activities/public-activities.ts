import { Effect, Record, Schema, SchemaAST, Struct, Tuple } from "effect";

import { ActivityTypes, Time, pageFields } from "@runeprofile/contract/paging";
import type {
  AccountNotFound,
  InvalidCursor,
} from "@runeprofile/contract/site/errors";
import { AccountType } from "@runeprofile/domain/account";
import { Activity, ActivityType } from "@runeprofile/domain/activity";
import { namesInActivity } from "@runeprofile/domain/activity-names";

import type { Page } from "../paging/page.ts";
import {
  Timestamp,
  activityFilters,
  details,
  page,
} from "../public/documentation.ts";
import { invalidCursor, notFound } from "../public/errors.ts";
import { publicPageQuery } from "../public/released-cursors.ts";

/** The feeds of the public API, which all take the same filters. */

const fields = {
  enriched: Schema.optionalKey(
    Schema.Record(Schema.String, Schema.String).annotate({
      description:
        "Human-readable resolved names for IDs in data (e.g. itemName, questName, tierName)",
      examples: [{ itemName: "Twisted bow" }],
    }),
  ),
  createdAt: Timestamp,
};

/** People generate code from the docs, where these are the names of types. */
const NAMES: Record<ActivityType, string> = {
  level_up: "LevelUp",
  new_item_obtained: "NewItemObtained",
  achievement_diary_tier_completed: "DiaryTierCompleted",
  combat_achievement_tier_completed: "CombatTierCompleted",
  combat_achievement_tier_reached: "CombatTierReached",
  combat_achievement_task_completed: "CombatTaskCompleted",
  quest_completed: "QuestCompleted",
  maxed: "Maxed",
  xp_milestone: "XpMilestone",
  valuable_drop: "ValuableDrop",
  pet_obtained: "PetObtained",
  kc_milestone: "KcMilestone",
};

const isActivityType = Schema.is(ActivityType);

const inFeed = <const Fields extends Schema.Struct.Fields>(
  fields: Fields,
  suffix: string,
) => {
  const withFields = Schema.fieldsAssign(fields);
  const { members } = Activity.mapMembers(
    Tuple.map(
      Struct.lambda<typeof withFields>((member) => {
        const type = member.fields["type"]?.ast;
        const name =
          type && SchemaAST.isLiteral(type) && isActivityType(type.literal)
            ? NAMES[type.literal]
            : "";
        return withFields(member).annotate({ identifier: `${name}${suffix}` });
      }),
    ),
  );
  return Schema.Union(members, { mode: "oneOf" });
};

/** In the feed of one player. */
export const PlayerActivity = inFeed(fields, "Activity");

/** In the feed of a clan or a group. */
export const MemberActivity = inFeed(
  {
    ...fields,
    account: Schema.Struct({
      username: Schema.String,
      accountType: AccountType,
    }),
  },
  "ClanActivity",
);

export const activitiesPage = <Item extends Schema.Constraint>(item: Item) =>
  Schema.Struct({
    activities: Schema.Array(item),
    ...pageFields("results"),
  });

const limit = { of: "activities", max: 50, default: 20 };

export const activitiesQuery = {
  ...publicPageQuery(limit),
  activityTypes: Schema.optionalKey(ActivityTypes),
  from: Schema.optionalKey(Time),
  to: Schema.optionalKey(Time),
};
export const activitiesDetails = details({
  parameters: { ...page(limit), ...activityFilters },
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
