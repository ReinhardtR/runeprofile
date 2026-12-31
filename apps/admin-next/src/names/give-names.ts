import { Effect } from "effect";
import { Command } from "effect/ui";

import { STALE_HOLDER_DAYS } from "@runeprofile/runescape/usernames";
import { plural } from "@runeprofile/ui/numbers";

import type { WantedName } from "../accounts/account.ts";
import { AccountsTag } from "../accounts/account.ts";
import { AdminClient } from "../api/admin-client.ts";
import { messageOf } from "../api/api-error.ts";
import { Outcome, bulkButton } from "../components/bulk-button.ts";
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
        const { username, wantedName } = claim;
        return accounts.giveName({ payload: grantOf(claim) }).pipe(
          Effect.match({
            onSuccess: () => ({
              isDone: true,
              text: `Gave ${wantedName.name} to ${username}`,
            }),
            onFailure: (failure) => ({
              isDone: false,
              text: `${username} didn't get ${wantedName.name}: ${messageOf(failure)}`,
            }),
          }),
        );
      };
    }),
  );
}

export const GiveFreeNamesButton = bulkButton({
  name: "GiveFreeNamesButton",
  item: NameClaim,
  keyOf: ({ accountId }) => accountId,
  label: (count) => `Give ${count} free names`,
  ask: (count) => ({
    title: `Give ${count} free names?`,
    description: `Nobody has them, or only someone who hasn't synced for ${STALE_HOLDER_DAYS} days or more. Those players get a placeholder name.`,
  }),
  done: (count) => `Gave ${plural(count, "free name")}`,
  run: (claim) => GiveFreeName.make(claim),
  refreshes: [AccountsTag, NamesTag],
});
