import { Effect } from "effect";
import { Command } from "effect/ui";

import { plural } from "@runeprofile/ui/numbers";

import type { WantedName } from "../accounts/account.ts";
import { AccountsTag } from "../accounts/account.ts";
import { AdminClient } from "../api/admin-client.ts";
import { whatFailed } from "../api/api-error.ts";
import { Outcome, bulkButton } from "../components/bulk-button.ts";
import { FreeNamesDialog } from "./free-names-dialog.ts";
import { NameClaim, NamesTag } from "./names-api.ts";

/** Nobody plays under the name that they want, as far as we know. */
export const isFree = ({ holder }: WantedName): boolean =>
  holder === null || holder.isStale;

/** With what the admin saw, so nothing happens when that changed. */
export const grantOf = ({
  accountId,
  username,
  wantedName: { holder, name },
}: Pick<NameClaim, "accountId" | "username" | "wantedName">) => ({
  accountId,
  username,
  wantedName: {
    name,
    holder: holder && {
      username: holder.username,
      updatedAt: holder.updatedAt,
    },
  },
});

/** One of many. */
export class GiveFreeName extends Command.Service<GiveFreeName>()(
  "names/GiveFreeName",
  { args: NameClaim.fields, success: Outcome },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { accounts } = yield* AdminClient;
      return (claim) => {
        const { accountId, username, wantedName } = claim;
        const { name } = wantedName;
        // Another one of the list can have brought it along.
        const hasIt = accounts.find({ payload: { username: name } }).pipe(
          Effect.map(({ id }) => id === accountId),
          Effect.orElseSucceed(() => false),
        );
        return accounts
          .giveName({ payload: { ...grantOf(claim), onlyIfFree: true } })
          .pipe(
            Effect.as({ isDone: true, text: `Gave ${name} to ${username}` }),
            Effect.catch((failure) =>
              Effect.map(hasIt, (hasIt) => {
                const { reason, title } = whatFailed(failure, {
                  failed: `${username} didn't get ${name}`,
                  unsure: `${username} may have ${name}`,
                });
                return hasIt
                  ? { isDone: true, text: `${username} has ${name} already` }
                  : { isDone: false, text: `${title}: ${reason}` };
              }),
            ),
          );
      };
    }),
  );
}

export const GiveFreeNamesButton = bulkButton({
  name: "GiveFreeNamesButton",
  item: NameClaim,
  keyOf: ({ accountId }) => accountId,
  label: () => "Give free names",
  ask: {
    choose: (h, { items, onClose, onConfirm }) =>
      FreeNamesDialog(h, {
        key: "choose",
        props: { claims: items },
        onEmit: {
          Confirmed: ({ keys }) => onConfirm(keys),
          Cancelled: () => onClose(),
        },
      }),
  },
  done: (count) => `Gave ${plural(count, "name")}`,
  run: (claim) => GiveFreeName.make(claim),
  refreshes: [AccountsTag, NamesTag],
});
