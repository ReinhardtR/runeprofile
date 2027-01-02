import { Schema } from "effect";

import { ClearName, GiveName } from "../accounts/queries.ts";
import { actionButton } from "../components/action-button.ts";
import { daysAgo } from "./days-ago.ts";
import { grantOf, isFree } from "./give-names.ts";
import { NameClaim } from "./names-api.ts";

const props = Schema.Struct({
  accountId: NameClaim.fields.accountId,
  username: NameClaim.fields.username,
  wantedName: NameClaim.fields.wantedName,
  /** Null when the hiscores give no clear answer. */
  rightful: Schema.NullOr(Schema.Literals(["claimant", "holder"])),
});

export const GiveNameButton = actionButton({
  name: "GiveNameButton",
  props: Schema.Struct({
    ...props.fields,
    /** The hiscores have the XP of someone else for that name. */
    isDoubtful: Schema.Boolean,
  }),
  variant: ({ rightful }) =>
    rightful === "claimant" ? "primary" : "secondary",
  label: ({ username }) => `Give it to ${username}`,
  ask: ({ isDoubtful, username, wantedName }) => {
    const { holder, name } = wantedName;
    const isActive = holder !== null && !isFree(wantedName);
    const reasons = [
      isDoubtful &&
        `The hiscores have other XP for ${name} than ${username} has.`,
      isActive &&
        `${holder.username} synced ${daysAgo(holder.idleDays)}, so they may still play with it.`,
      holder !== null && `${holder.username} gets a placeholder name.`,
    ].filter((reason) => reason !== false);
    return isDoubtful || isActive
      ? {
          title: `Give ${name} to ${username}?`,
          description: reasons.join(" "),
          isDangerous: true,
        }
      : null;
  },
  run: (props) =>
    GiveName.make({ payload: { ...grantOf(props), onlyIfFree: false } }),
  done: ({ username, wantedName }) => `Gave ${wantedName.name} to ${username}`,
});

export const ClearNameButton = actionButton({
  name: "ClearNameButton",
  props,
  variant: ({ rightful }) => (rightful === "holder" ? "primary" : "secondary"),
  label: ({ wantedName: { holder } }) =>
    holder === null ? "Don't give it" : `${holder.username} keeps it`,
  run: ({ accountId, wantedName }) =>
    ClearName.make({ payload: { accountId, name: wantedName.name } }),
  done: ({ username, wantedName: { holder, name } }) =>
    holder === null
      ? `Didn't give ${name} to ${username}`
      : `${holder.username} keeps it, and ${username} doesn't wait for it anymore`,
});
