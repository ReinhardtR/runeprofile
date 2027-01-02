import { Effect } from "effect";
import { Command } from "effect/ui";

import { plural } from "@runeprofile/ui/numbers";

import { ActivitiesTag } from "../activities/activities-api.ts";
import { AdminClient } from "../api/admin-client.ts";
import { type Failure, messageOf } from "../api/api-error.ts";
import { Outcome, bulkButton } from "../components/bulk-button.ts";
import { ItemsTag } from "../items/items-api.ts";
import { DiscrepanciesTag, ListedDiscrepancy } from "./discrepancies-api.ts";
import { needsALook } from "./needs-a-look.ts";
import { reconciledText } from "./reconciled-text.ts";

/** The list can still have one for a minute after it was handled. */
export const keyOf = ({
  accountId,
  detectedAt,
}: Pick<ListedDiscrepancy, "accountId" | "detectedAt">): string =>
  `${accountId} ${detectedAt}`;

const failed = (username: string) => (failure: Failure) =>
  Effect.succeed({
    isDone: false,
    text: `${username}: ${messageOf(failure)}`,
  });

/** Fixes one if it is an old bug of ours, and leaves it alone if not. */
export class FixKnownMistake extends Command.Service<FixKnownMistake>()(
  "discrepancies/FixKnownMistake",
  { args: ListedDiscrepancy.fields, success: Outcome },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { discrepancies } = yield* AdminClient;
      return Effect.fnUntraced(
        function* ({ accountId, username }) {
          const found = yield* discrepancies.find({ payload: { accountId } });
          if (found === null) {
            return { isDone: true, text: `${username} was handled already` };
          }
          const reason = needsALook(found);
          if (reason !== null) {
            return { isDone: false, text: `${username}: ${reason}` };
          }
          const reconciled = yield* discrepancies.reconcile({
            payload: { accountId, detectedAt: found.detectedAt },
          });
          return {
            isDone: true,
            text: `Fixed ${username}: ${reconciledText(reconciled)}`,
          };
        },
        (effect, { username }) => Effect.catch(effect, failed(username)),
      );
    }),
  );
}

export class IgnoreDiscrepancy extends Command.Service<IgnoreDiscrepancy>()(
  "discrepancies/IgnoreDiscrepancy",
  { args: ListedDiscrepancy.fields, success: Outcome },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { discrepancies } = yield* AdminClient;
      return ({ accountId, detectedAt, username }) =>
        discrepancies
          .dismiss({ payload: { accountId, detectedAt } })
          .pipe(
            Effect.as({ isDone: true, text: `Ignored ${username}` }),
            Effect.catch(failed(username)),
          );
    }),
  );
}

export const FixKnownMistakesButton = bulkButton({
  name: "FixKnownMistakesButton",
  item: ListedDiscrepancy,
  keyOf,
  label: () => "Fix the known mistakes",
  ask: (count) => ({
    title: "Fix the known mistakes?",
    description: `This looks at ${count} players. An old bug of ours gave players items they didn't have: Graceful, Decorative and such, or announced between 14 October and 13 November 2025. Who only has those gets the items that the game says, and loses the activities about the others. This can't be undone. Anyone else stays, and you hear why.`,
    isDangerous: true,
  }),
  done: (count) => `Fixed the known mistakes of ${plural(count, "player")}`,
  run: (listed) => FixKnownMistake.make(listed),
  refreshes: [ActivitiesTag, DiscrepanciesTag, ItemsTag],
});

export const IgnoreAllButton = bulkButton({
  name: "IgnoreAllButton",
  item: ListedDiscrepancy,
  keyOf,
  label: (count) => `Ignore all ${count}`,
  ask: (count) => ({
    title: `Ignore all ${count}?`,
    description:
      "Nothing changes for these players. One comes back when a sync finds a difference again.",
  }),
  done: (count) => `Ignored all ${count}`,
  run: (listed) => IgnoreDiscrepancy.make(listed),
  refreshes: [DiscrepanciesTag],
});
