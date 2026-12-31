import { Schema } from "effect";

import { AccountId } from "@runeprofile/domain/account";
import { TrashIcon } from "@runeprofile/ui/icons";
import { plural } from "@runeprofile/ui/numbers";

import { actionButton } from "../components/action-button.ts";
import { RemoveActivities } from "./queries.ts";

const count = (ids: ReadonlyArray<string>) =>
  plural(ids.length, "activity", "activities");

export const RemoveActivitiesButton = actionButton({
  name: "RemoveActivitiesButton",
  props: Schema.Struct({
    accountId: AccountId,
    activityIds: Schema.NonEmptyArray(Schema.String),
  }),
  variant: "danger",
  label: ({ activityIds }) => `Delete ${count(activityIds)}`,
  ask: ({ activityIds }) => ({
    title: `Delete ${count(activityIds)}?`,
    description: "They go from the profile and the clan. This can't be undone.",
    isDangerous: true,
  }),
  run: (payload) => RemoveActivities.make({ payload }),
  done: ({ activityIds }) => `Deleted ${count(activityIds)}`,
});

/** One of them, at the end of its row. */
export const RemoveActivityButton = actionButton({
  name: "RemoveActivityButton",
  props: Schema.Struct({
    accountId: AccountId,
    activityId: Schema.String,
    about: Schema.String,
  }),
  variant: "quietDanger",
  icon: TrashIcon,
  label: () => "Delete",
  fullLabel: ({ about }) => `Delete "${about}"`,
  ask: ({ about }) => ({
    title: "Delete this activity?",
    description: `${about}\nIt goes from the profile and the clan. This can't be undone.`,
    isDangerous: true,
  }),
  run: ({ accountId, activityId }) =>
    RemoveActivities.make({
      payload: { accountId, activityIds: [activityId] },
    }),
  done: ({ about }) => `Deleted "${about}"`,
});
