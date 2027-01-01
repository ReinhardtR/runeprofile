import { Schema } from "effect";

import { ClanPageStatus } from "@runeprofile/domain/clan";

import { actionButton } from "../components/action-button.ts";
import { SeenPage } from "./clan-pages-api.ts";
import { ApproveClanPage, BlockClanPage, UnblockClanPage } from "./queries.ts";

const props = Schema.Struct({ ...SeenPage.fields, status: ClanPageStatus });
type Props = typeof props.Type;

const payloadOf = ({ clanId, clanName, updatedAt }: Props) => ({
  payload: { clanId, clanName, updatedAt },
});

export const ApproveButton = actionButton({
  name: "ApproveButton",
  props,
  variant: "primary",
  label: () => "Approve",
  fullLabel: ({ clanName }) => `Approve the page of ${clanName}`,
  run: (page) => ApproveClanPage.make(payloadOf(page)),
  done: ({ clanName }) => `Approved the page of ${clanName}`,
});

/** What doesn't show can't be taken down. */
const wordOf = ({ status }: Props) =>
  status === "approved" ? "Take down" : "Turn down";

export const BlockButton = actionButton({
  name: "BlockButton",
  props,
  variant: ({ status }) => (status === "approved" ? "danger" : "secondary"),
  label: wordOf,
  fullLabel: (page) => `${wordOf(page)} the page of ${page.clanName}`,
  ask: (page) => ({
    title: `${wordOf(page)} the page of ${page.clanName}?`,
    description:
      "This deletes its logo, banner and links, and the clan can't change the page until you allow it again.",
    isDangerous: true,
  }),
  run: (page) => BlockClanPage.make(payloadOf(page)),
  done: (page) =>
    `${page.status === "approved" ? "Took" : "Turned"} down the page of ${page.clanName}`,
});

export const UnblockButton = actionButton({
  name: "UnblockButton",
  props,
  label: () => "Allow again",
  fullLabel: ({ clanName }) => `Allow a page for ${clanName} again`,
  run: (page) => UnblockClanPage.make(payloadOf(page)),
  done: ({ clanName }) => `Allowed again: ${clanName} can send a page`,
});
