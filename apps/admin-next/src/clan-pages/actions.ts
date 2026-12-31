import { Schema } from "effect";

import { ClanPageStatus } from "@runeprofile/domain/clan";

import { actionButton } from "../components/action-button.ts";
import { SeenPage } from "./clan-pages-api.ts";
import { ApproveClanPage, BlockClanPage, UnblockClanPage } from "./queries.ts";

const props = Schema.Struct({
  ...SeenPage.fields,
  status: ClanPageStatus,
  /** Who sent it: a clan can have more than one. */
  from: Schema.String,
});

export const ApproveButton = actionButton({
  name: "ApproveButton",
  props: Schema.Struct({
    ...props.fields,
    /** Whose page shows now. */
    replaces: Schema.NullOr(Schema.String),
  }),
  variant: ({ status }) => (status === "pending" ? "primary" : "secondary"),
  label: () => "Approve",
  fullLabel: ({ clanName, from }) =>
    `Approve the page of ${clanName} from ${from}`,
  run: ({ accountId, clanName, updatedAt }) =>
    ApproveClanPage.make({ payload: { accountId, clanName, updatedAt } }),
  done: ({ clanName, replaces }) =>
    replaces === null
      ? `Approved the page of ${clanName}`
      : `Approved the page of ${clanName}. The one from ${replaces} is kept, but doesn't show`,
});

/** What doesn't show can't be taken down. */
const isHidden = ({ status }: { readonly status: ClanPageStatus }) =>
  status !== "approved";

export const BlockButton = actionButton({
  name: "BlockButton",
  props,
  variant: (page) => (isHidden(page) ? "secondary" : "danger"),
  label: (page) => (isHidden(page) ? "Turn down" : "Take down"),
  fullLabel: (page) =>
    `${isHidden(page) ? "Turn down" : "Take down"} the page of ${page.clanName} from ${page.from}`,
  ask: (page) => ({
    title: `${isHidden(page) ? "Turn down" : "Take down"} the page of ${page.clanName}?`,
    description:
      "This deletes its logo, banner and links, and its owner can't change the page until you allow it again.",
    isDangerous: true,
  }),
  run: ({ accountId, clanName, updatedAt }) =>
    BlockClanPage.make({ payload: { accountId, clanName, updatedAt } }),
  done: (page) =>
    `${isHidden(page) ? "Turned down" : "Took down"} the page of ${page.clanName}`,
});

export const UnblockButton = actionButton({
  name: "UnblockButton",
  props,
  label: () => "Allow again",
  fullLabel: ({ clanName, from }) => `Allow ${from} again for ${clanName}`,
  run: ({ accountId }) => UnblockClanPage.make({ payload: { accountId } }),
  done: ({ clanName }) => `Allowed again: ${clanName} can send a page`,
});
