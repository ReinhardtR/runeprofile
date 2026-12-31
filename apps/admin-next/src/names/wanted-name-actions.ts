import { Schema } from "effect";

import { AccountId } from "@runeprofile/domain/account";

import { WantedName } from "../accounts/account.ts";
import { ClearName, GiveName } from "../accounts/queries.ts";
import { actionButton } from "../components/action-button.ts";

const props = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  wantedName: WantedName,
});

/** Another account can have the name. That one gets a placeholder. */
export const GiveNameButton = actionButton({
  name: "GiveNameButton",
  props,
  label: () => "Resolve",
  ask: ({ username, wantedName: { holder, name } }) => ({
    title: `Rename ${username} to ${name}?`,
    description:
      holder === null
        ? "The name is free, so nobody else changes."
        : `${holder.username} hasn't synced for ${holder.idleDays} days and gets a placeholder name.`,
    isDangerous: holder !== null && !holder.isStale,
  }),
  run: ({ accountId, username, wantedName: { holder, name } }) =>
    GiveName.make({
      payload: {
        accountId,
        username,
        wantedName: {
          name,
          holder: holder && {
            username: holder.username,
            updatedAt: holder.updatedAt,
          },
        },
      },
    }),
  done: ({ username, wantedName }) =>
    `Renamed ${username} to ${wantedName.name}`,
});

export const ClearNameButton = actionButton({
  name: "ClearNameButton",
  props,
  label: () => "Clear",
  run: ({ accountId, wantedName }) =>
    ClearName.make({ payload: { accountId, name: wantedName.name } }),
  done: ({ username }) => `Cleared the name that ${username} waits for`,
});
