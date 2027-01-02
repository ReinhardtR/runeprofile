import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ClanManagement } from "@runeprofile/contract/site/customize";
import { buttonClass, linkClass } from "@runeprofile/ui/button";
import { Note } from "@runeprofile/ui/note";

import { DISCORD_INVITE_URL, newTab } from "../components/external-links.ts";
import { ClaimClan } from "./change-clan.ts";
import {
  CustomizeSession,
  SessionMessage,
  failureOf,
  runningIn,
} from "./session.ts";

const Message = UiSchema.TaggedEnum({
  Clicked: {},
  Claimed: {},
  Failed: { message: Schema.String },
});
type H = Html.H<typeof Message.Type>;

const AskOnDiscord = (h: H) =>
  h.a
    .attrs({ href: DISCORD_INVITE_URL, ...newTab })
    .class(linkClass)
    .children("Ask on our Discord");

/** Whether there is anything to say about who the clan belongs to. */
export const hasClaimNews = (management: ClanManagement) =>
  management.isNameInUse ||
  management.isBlocked ||
  management.canClaim ||
  management.claim !== null;

/** For who owns the clan in the game: how it becomes theirs here. */
export const ClaimButton = Html.component({
  name: "ClaimButton",
  props: Schema.Struct({
    username: Schema.String,
    clanName: Schema.String,
    management: ClanManagement,
  }),
  model: Schema.Null,
  message: Message,
  reads: { session: CustomizeSession },
}).make({
  init: () => null,
  update: {
    Clicked: ($) =>
      $.send(
        CustomizeSession,
        SessionMessage.StartedAction({ name: "ClaimClan" }),
      ).run(
        ClaimClan.make({ username: $.props.username }).pipe(
          Command.match({
            onSuccess: () => Message.Claimed(),
            onFailure: ({ message }) => Message.Failed({ message }),
          }),
        ),
      ),
    Claimed: ($) => $.send(CustomizeSession, SessionMessage.FinishedAction()),
    Failed: ($, { message }) =>
      $.send(
        CustomizeSession,
        SessionMessage.FailedAction({ name: "ClaimClan", message }),
      ),
  },
  view: (h) => {
    const { clanName, management } = h.props;
    const { canClaim, claim, isBlocked, isNameInUse, renamedFrom } = management;
    const running = runningIn(h.reads.session);
    const failure = failureOf(h.reads.session, "ClaimClan");
    const Text = h.p.class("text-muted-foreground");
    return h.div.class("contents").children(
      isBlocked &&
        Text.children(
          `${clanName} can't be managed right now. `,
          AskOnDiscord(h),
          " if you think that's wrong.",
        ),
      isNameInUse &&
        Note(h, {
          variant: "warning",
          title: "Another clan here has your new name",
          children:
            "Your clan got a name in the game that another clan on RuneProfile still has. We look at who it belongs to. Until then your clan keeps its page, staff, members and competitions here, under its old name.",
        }),
      claim === "pending" &&
        !isNameInUse &&
        Text.children(
          `Claim sent in. We check that you own ${clanName}, because we couldn't tell from the profiles of your members.`,
        ),
      claim === "denied" &&
        Text.children(
          `Your claim on ${clanName} was turned down. `,
          AskOnDiscord(h),
          " if you think that's wrong.",
        ),
      canClaim &&
        Text.children(
          renamedFrom === null
            ? `You own ${clanName} in the game. Claim it to change its page, keep its members up to date and pick staff who help you. It's free.`
            : `Did you rename ${renamedFrom} to ${clanName}? It moves over by itself once enough members updated their profile, with its page and staff. Claim it if you don't want to wait.`,
        ),
      canClaim &&
        h.button
          .attr("type", "button")
          .disabled(running !== undefined)
          .on("click", Message.Clicked())
          .class(buttonClass({ variant: "primary" }))
          .children(running === "ClaimClan" ? "Claiming" : `Claim ${clanName}`),
      failure &&
        h.p.attr("role", "alert").class("text-danger").children(failure),
    );
  },
});
