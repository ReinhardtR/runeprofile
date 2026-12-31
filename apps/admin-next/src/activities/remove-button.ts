import { Schema } from "effect";

import { AccountId } from "@runeprofile/domain/account";

import { actionButton } from "../components/action-button.ts";
import { RemoveActivities } from "./queries.ts";

export const RemoveActivitiesButton = actionButton({
  name: "RemoveActivitiesButton",
  props: Schema.Struct({
    accountId: AccountId,
    activityIds: Schema.NonEmptyArray(Schema.String),
  }),
  label: ({ activityIds }) => `Delete ${activityIds.length}`,
  ask: ({ activityIds }) => ({
    title: `Delete ${activityIds.length} activities?`,
    description: "This can't be undone.",
    isDangerous: true,
  }),
  run: (payload) => RemoveActivities.make({ payload }),
  done: ({ activityIds }) => `Deleted ${activityIds.length} activities`,
});
