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
  fullLabel: ({ clanName }) => `Approve ${clanName}`,
  run: (payload) => ApproveClanPage.make({ payload }),
  done: ({ clanName }) => `Approved ${clanName}`,
});

export const BlockButton = actionButton({
  name: "BlockButton",
  props: Schema.Struct({ ...SeenPage.fields, status: ClanPageStatus }),
  variant: ({ status }) => (status === "pending" ? "secondary" : "danger"),
  label: ({ status }) => (status === "pending" ? "Turn down" : "Block"),
  fullLabel: ({ clanName, status }) =>
    `${status === "pending" ? "Turn down" : "Block"} ${clanName}`,
  ask: ({ clanName }) => ({
    title: `Take down the page of ${clanName}?`,
    description:
      "This deletes its logo, banner and links, and its owner can't change the page until you allow it again.",
    isDangerous: true,
  }),
  run: ({ accountId }) => BlockClanPage.make({ payload: { accountId } }),
  done: ({ clanName }) => `Blocked ${clanName}`,
});

export const UnblockButton = actionButton({
  name: "UnblockButton",
  props: SeenPage,
  label: () => "Allow again",
  fullLabel: ({ clanName }) => `Allow again for ${clanName}`,
  run: ({ accountId }) => UnblockClanPage.make({ payload: { accountId } }),
  done: ({ clanName }) => `${clanName} can send a page again`,
});
