import { Schema } from "effect";

import { actionButton } from "../components/action-button.ts";
import { SeenPage } from "./clan-pages-api.ts";
import { ApproveClanPage, BlockClanPage, UnblockClanPage } from "./queries.ts";

const props = Schema.Struct({ ...SeenPage.fields, isChange: Schema.Boolean });
type Props = typeof props.Type;

const payloadOf = ({ isChange: _, ...payload }: Props) => ({ payload });

/** What it is about, in a sentence. */
const whatOf = ({ clanName, isChange }: Props) =>
  isChange ? `the change of ${clanName}` : `the page of ${clanName}`;

export const ApproveButton = actionButton({
  name: "ApproveButton",
  props,
  variant: "primary",
  label: () => "Approve",
  fullLabel: (page) => `Approve ${whatOf(page)}`,
  run: (page) => ApproveClanPage.make(payloadOf(page)),
  done: (page) => `Approved ${whatOf(page)}`,
});

/** What doesn't show can't be taken down. */
const wordOf = ({ status }: Props) =>
  status === "approved" ? "Take down" : "Turn down";

export const BlockButton = actionButton({
  name: "BlockButton",
  props,
  variant: ({ status }) => (status === "approved" ? "danger" : "secondary"),
  label: wordOf,
  fullLabel: (page) => `${wordOf(page)} ${whatOf(page)}`,
  ask: (page) => ({
    title: `${wordOf(page)} ${whatOf(page)}?`,
    description: page.isChange
      ? "This deletes the change. The page that shows now stays, and the clan can send another change."
      : "This deletes its logo, banner and links, and any change that waits. The clan can't change the page until you allow it again.",
    isDangerous: true,
  }),
  run: (page) => BlockClanPage.make(payloadOf(page)),
  done: (page) =>
    `${page.status === "approved" ? "Took" : "Turned"} down ${whatOf(page)}`,
});

export const UnblockButton = actionButton({
  name: "UnblockButton",
  props,
  label: () => "Allow again",
  fullLabel: ({ clanName }) => `Allow a page for ${clanName} again`,
  run: (page) => UnblockClanPage.make(payloadOf(page)),
  done: ({ clanName }) => `Allowed again: ${clanName} can send a page`,
});
