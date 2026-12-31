import { Schema } from "effect";

import { ClanPageStatus } from "@runeprofile/domain/clan";

import { actionButton } from "../components/action-button.ts";
import { SeenPage } from "./clan-pages-api.ts";
import { ApproveClanPage, BlockClanPage, UnblockClanPage } from "./queries.ts";

export const ApproveButton = actionButton({
  name: "ApproveButton",
  props: SeenPage,
  variant: "primary",
  label: () => "Approve",
  fullLabel: ({ clanName }) => `Approve the page of ${clanName}`,
  run: (payload) => ApproveClanPage.make({ payload }),
  done: ({ clanName }) => `Approved the page of ${clanName}`,
});

/** Before it was ever on the site, there is nothing to take down. */
const isNew = ({ status }: { readonly status: ClanPageStatus }) =>
  status === "pending";

export const BlockButton = actionButton({
  name: "BlockButton",
  props: Schema.Struct({ ...SeenPage.fields, status: ClanPageStatus }),
  variant: (page) => (isNew(page) ? "secondary" : "danger"),
  label: (page) => (isNew(page) ? "Turn down" : "Take down"),
  fullLabel: (page) =>
    `${isNew(page) ? "Turn down" : "Take down"} the page of ${page.clanName}`,
  ask: (page) => ({
    title: `${isNew(page) ? "Turn down" : "Take down"} the page of ${page.clanName}?`,
    description:
      "This deletes its logo, banner and links, and its owner can't change the page until you allow it again.",
    isDangerous: true,
  }),
  run: ({ accountId }) => BlockClanPage.make({ payload: { accountId } }),
  done: (page) =>
    `${isNew(page) ? "Turned down" : "Took down"} the page of ${page.clanName}`,
});

export const UnblockButton = actionButton({
  name: "UnblockButton",
  props: SeenPage,
  label: () => "Allow again",
  fullLabel: ({ clanName }) => `Allow again for ${clanName}`,
  run: ({ accountId }) => UnblockClanPage.make({ payload: { accountId } }),
  done: ({ clanName }) => `Allowed again: ${clanName} can send a page`,
});
