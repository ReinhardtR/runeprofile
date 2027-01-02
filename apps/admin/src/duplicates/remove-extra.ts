import { Array, Effect } from "effect";
import { Command } from "effect/ui";

import { plural } from "@runeprofile/ui/numbers";

import { knownAs } from "../accounts/known-as.ts";
import { ActivitiesTag } from "../activities/activities-api.ts";
import { AdminClient } from "../api/admin-client.ts";
import { messageOf } from "../api/api-error.ts";
import { Outcome, bulkButton } from "../components/bulk-button.ts";
import { DuplicatesAccount, RECENT_DAYS } from "./duplicates-api.ts";
import { repeatedIn, signsOfPrivateServer } from "./mark-duplicates.ts";

/** What the search counted of one player, unless a person has to look. */
export class RemoveExtra extends Command.Service<RemoveExtra>()(
  "duplicates/RemoveExtra",
  { args: DuplicatesAccount.fields, success: Outcome },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* AdminClient;
      return Effect.fnUntraced(
        function* ({ accountId, extra, ...player }) {
          const username = knownAs(player);
          const activities = yield* api.duplicates.list({
            payload: { accountId },
          });
          const sign = signsOfPrivateServer(activities);
          if (sign !== null) {
            return {
              isDone: false,
              text: `${username} ${sign}, so look at this one yourself.`,
            };
          }
          const still = Array.intersection(
            extra.map(({ id }) => id),
            repeatedIn(activities),
          );
          if (!Array.isReadonlyArrayNonEmpty(still)) {
            return { isDone: true, text: `${username} has none anymore` };
          }
          if (still.length < extra.length) {
            return {
              isDone: false,
              text: `${username} changed since the search, so look at this one yourself.`,
            };
          }
          yield* api.activities.remove({
            payload: { accountId, activityIds: still },
          });
          return {
            isDone: true,
            text: `Deleted ${plural(still.length, "double activity", "double activities")} of ${username}`,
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
    description: `Only those that the search counted, of the last ${RECENT_DAYS} days. The oldest of each stays. Someone who was maxed or got nine 99s in a day is left alone, and you hear who. This can't be undone.`,
    isDangerous: true,
  }),
  done: (count) =>
    `Deleted the double activities of ${plural(count, "player")}`,
  run: (account) => RemoveExtra.make(account),
  refreshes: [ActivitiesTag],
});
