import { Array, Effect } from "effect";
import { Command } from "effect/ui";

import { plural } from "@runeprofile/ui/numbers";

import { knownAs } from "../accounts/known-as.ts";
import {
  ActivitiesTag,
  type SavedActivity,
} from "../activities/activities-api.ts";
import { AdminClient } from "../api/admin-client.ts";
import { messageOf } from "../api/api-error.ts";
import { Outcome, bulkButton } from "../components/bulk-button.ts";
import { DuplicatesAccount } from "./duplicates-api.ts";
import { markDuplicates } from "./mark-duplicates.ts";

/** Of someone who has it, more can be made up than what is there twice. */
export const hasMaxed = (activities: ReadonlyArray<SavedActivity>): boolean =>
  activities.some(({ type }) => type === "maxed");

/** Those of one player, unless a person has to look. */
export class RemoveExtra extends Command.Service<RemoveExtra>()(
  "duplicates/RemoveExtra",
  { args: DuplicatesAccount.fields, success: Outcome },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* AdminClient;
      return Effect.fnUntraced(
        function* ({ accountId, ...player }) {
          const username = knownAs(player);
          const activities = yield* api.duplicates.list({
            payload: { accountId },
          });
          if (hasMaxed(activities)) {
            return {
              isDone: false,
              text: `${username} was maxed, so look at this one yourself.`,
            };
          }
          const activityIds = markDuplicates(activities);
          if (!Array.isReadonlyArrayNonEmpty(activityIds)) {
            return { isDone: true, text: `${username} has none anymore` };
          }
          yield* api.activities.remove({ payload: { accountId, activityIds } });
          return {
            isDone: true,
            text: `Deleted ${plural(activityIds.length, "double activity", "double activities")} of ${username}`,
          };
        },
        (effect, player) =>
          Effect.catch(effect, (failure) =>
            Effect.succeed({
              isDone: false,
              text: `${knownAs(player)}: ${messageOf(failure)}`,
            }),
          ),
      );
    }),
  );
}

export const RemoveAllExtraButton = bulkButton({
  name: "RemoveAllExtraButton",
  item: DuplicatesAccount,
  keyOf: ({ accountId }) => accountId,
  label: (count) => `Delete the double activities of ${count} players`,
  ask: (count) => ({
    title: `Delete the double activities of ${count} players?`,
    description:
      "The oldest of each stays. Someone who was maxed is left alone, and you hear who. This can't be undone.",
    isDangerous: true,
  }),
  done: (count) =>
    `Deleted the double activities of ${plural(count, "player")}`,
  run: (account) => RemoveExtra.make(account),
  refreshes: [ActivitiesTag],
});
