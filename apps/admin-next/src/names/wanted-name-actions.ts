import { Schema } from "effect";

import { ClearName, GiveName } from "../accounts/queries.ts";
import { actionButton } from "../components/action-button.ts";
import { grantOf, isFree } from "./give-names.ts";
import { NameClaim } from "./names-api.ts";

const props = Schema.Struct({
  accountId: NameClaim.fields.accountId,
  username: NameClaim.fields.username,
  wantedName: NameClaim.fields.wantedName,
});

export const GiveNameButton = actionButton({
  name: "GiveNameButton",
  props,
  variant: "primary",
  label: ({ username }) => `Give it to ${username}`,
  ask: ({ username, wantedName }) => {
    const { holder, name } = wantedName;
    return holder === null || isFree(wantedName)
      ? null
      : {
          title: `Give ${name} to ${username}?`,
          description: `${holder.username} synced ${holder.idleDays} days ago, so they may still play with it. They get a placeholder name.`,
          isDangerous: true,
        };
  },
  run: (props) => GiveName.make({ payload: grantOf(props) }),
  done: ({ username, wantedName }) => `${username} is ${wantedName.name} now`,
});

export const ClearNameButton = actionButton({
  name: "ClearNameButton",
  props,
  label: () => "Leave it",
  run: ({ accountId, wantedName }) =>
    ClearName.make({ payload: { accountId, name: wantedName.name } }),
  done: ({ username, wantedName }) =>
    `${username} doesn't wait for ${wantedName.name} anymore`,
});
