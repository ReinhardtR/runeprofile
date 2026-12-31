import { Schema } from "effect";

import { AccountId } from "@runeprofile/domain/account";

import { actionButton } from "../components/action-button.ts";
import { SetAllowed, UnbanAccount } from "./queries.ts";

export const UnbanButton = actionButton({
  name: "UnbanButton",
  props: Schema.Struct({
    accountId: AccountId,
    username: Schema.String,
    hasProfile: Schema.Boolean,
  }),
  label: () => "Unban",
  fullLabel: ({ username }) => `Unban ${username}`,
  ask: ({ hasProfile, username }) => ({
    title: `Unban ${username}?`,
    description: hasProfile
      ? "The profile gets its name back at the next sync."
      : "Their next sync makes a new profile.",
  }),
  run: ({ accountId }) => UnbanAccount.make({ payload: { accountId } }),
  done: ({ username }) => `${username} is unbanned`,
});

export const AllowButton = actionButton({
  name: "AllowButton",
  props: Schema.Struct({
    accountId: AccountId,
    username: Schema.String,
    isAllowed: Schema.Boolean,
  }),
  label: ({ isAllowed }) => (isAllowed ? "Undo" : "Let in"),
  fullLabel: ({ isAllowed, username }) =>
    isAllowed ? `Undo letting in ${username}` : `Let in ${username}`,
  run: ({ accountId, isAllowed }) =>
    SetAllowed.make({ payload: { accountId, isAllowed: !isAllowed } }),
  done: ({ isAllowed, username }) =>
    isAllowed
      ? `${username} is refused again`
      : `${username} gets a profile at the next sync`,
});
