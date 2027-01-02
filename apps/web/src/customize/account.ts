import { Schema } from "effect";
import type { View } from "effect/ui";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { PatreonConnection } from "@runeprofile/contract/site/customize";
import { Cosmetics } from "@runeprofile/domain/perks";
import { MAX_PATREON_PROFILES } from "@runeprofile/runescape/cosmetics";
import { buttonClass } from "@runeprofile/ui/button";
import { Note } from "@runeprofile/ui/note";

import { PATREON_URL, newTab } from "../components/external-links.ts";
import {
  Change,
  CustomizeSession,
  SessionMessage,
  failureOf,
  runningIn,
} from "./session.ts";

const LogOutMessage = UiSchema.TaggedEnum({ Clicked: {} });

/** In the size and color of the text around it. */
export const LogOut = Html.component({
  name: "LogOut",
  model: Schema.Null,
  message: LogOutMessage,
  reads: { session: CustomizeSession },
}).make({
  init: () => null,
  update: ($) =>
    $.send(
      CustomizeSession,
      SessionMessage.AskedFor({ change: Change.LogOut() }),
    ),
  view: (h) =>
    h.button
      .attr("type", "button")
      .disabled(runningIn(h.reads.session) !== undefined)
      .on("click", LogOutMessage.Clicked())
      .class("-my-1 shrink-0 py-2 underline-offset-4 hover:underline")
      .children("Log out"),
});

/** The page to customize, with a way out. */
export const AccountTitle = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  page: C,
) =>
  h.div
    .class("flex items-start justify-between gap-x-4")
    .children(
      h.h1.class("text-heading").children("Customize ", page),
      h.div.class("text-xs text-muted-foreground").children(LogOut(h, {})),
    );

export const PageLink = <M>(
  h: Html.H<M>,
  options: { readonly name: string; readonly href: string },
) =>
  h.a
    .attr("href", options.href)
    .class("text-mark underline-offset-4 hover:underline")
    .children(options.name);

export const JoinLink = <M>(h: Html.H<M>, label: string) =>
  h.a
    .attrs({ href: PATREON_URL, ...newTab })
    .class(buttonClass())
    .children(label);

const Message = UiSchema.TaggedEnum({
  ClickedConnect: {},
  ClickedDisconnect: {},
  PickedReplacement: { replace: Schema.String },
  KeptProfiles: {},
});
type H = Html.H<typeof Message.Type>;

const ErrorText = (h: H, message: string) =>
  h.p.attr("role", "alert").class("text-danger").children(message);

/** For when the Patreon already covers as many profiles as it can. */
const ReplaceChoice = (
  h: H,
  options: {
    readonly username: string;
    readonly profiles: ReadonlyArray<string>;
    readonly isBusy: boolean;
    readonly error: string | undefined;
  },
) => {
  const { username, profiles, isBusy, error } = options;
  return h.div
    .class("flex flex-col gap-y-2 rounded-box border border-border-strong p-3")
    .children(
      h.p.children(
        `Your Patreon already covers ${profiles.join(" and ")}. Which one should ${username} replace? That one loses its supporter perks. Its look is kept for if you switch back.`,
      ),
      profiles.map((replace) =>
        h.button
          .key(replace)
          .attr("type", "button")
          .disabled(isBusy)
          .on("click", Message.PickedReplacement({ replace }))
          .class(buttonClass())
          .children(`Replace ${replace}`),
      ),
      h.button
        .attr("type", "button")
        .disabled(isBusy)
        .on("click", Message.KeptProfiles())
        .class(buttonClass({ variant: "ghost" }))
        .children("Keep it as it is"),
      error && ErrorText(h, error),
    );
};

/** Which profiles a Patreon is on, and a way to take it off this one. */
const Connected = (
  h: H,
  options: {
    readonly username: string;
    readonly patreon: PatreonConnection;
    readonly isBusy: boolean;
  },
) => {
  const { username, patreon, isBusy } = options;
  const { otherProfiles } = patreon;
  const free = MAX_PATREON_PROFILES - 1 - otherProfiles.length;
  return h.div
    .class("flex justify-between gap-x-4 text-xs text-muted-foreground")
    .children(
      h.p.children(
        `Patreon connected to ${[username, ...otherProfiles].join(" and ")}.`,
        free > 0 &&
          " It covers one more account. Open this page from the plugin on that account to connect it.",
      ),
      h.button
        .attrs({
          type: "button",
          "aria-label": `Disconnect Patreon from ${username}`,
        })
        .disabled(isBusy)
        .on("click", Message.ClickedDisconnect())
        .class("shrink-0 self-start underline-offset-4 hover:underline")
        .children("Disconnect"),
    );
};

/** The Patreon on a profile, or the ways to get one on it. */
export const PatreonAccount = Html.component({
  name: "PatreonAccount",
  props: Schema.Struct({
    username: Schema.String,
    patreon: Schema.NullOr(PatreonConnection),
    /** Without a Patreon they can't save anything. */
    isNeeded: Schema.Boolean,
    joinLabel: Schema.String,
    /** What connecting is for. Left out when it's of no use. */
    connectNote: Schema.optional(Schema.String),
    /** To come back to from Patreon. */
    look: Schema.optional(Cosmetics),
  }),
  model: Schema.Null,
  message: Message,
  reads: { session: CustomizeSession },
}).make({
  init: () => null,
  update: {
    ClickedConnect: ($) =>
      $.send(
        CustomizeSession,
        SessionMessage.ClickedConnect({
          username: $.props.username,
          look: $.props.look,
        }),
      ),
    ClickedDisconnect: ($) =>
      $.send(
        CustomizeSession,
        SessionMessage.AskedFor({
          change: Change.Disconnect({ username: $.props.username }),
        }),
      ),
    PickedReplacement: ($, { replace }) =>
      $.send(
        CustomizeSession,
        SessionMessage.AskedFor({
          change: Change.Replace({ username: $.props.username, replace }),
        }),
      ),
    KeptProfiles: ($) =>
      $.send(CustomizeSession, SessionMessage.KeptProfiles()),
  },
  view: (h) => {
    const { username, patreon, isNeeded, joinLabel, connectNote } = h.props;
    const { session } = h.reads.session;
    const isBusy = runningIn(h.reads.session) !== undefined;
    // One of saving is beside its button.
    const failure = failureOf(
      h.reads.session,
      "Connect",
      "Disconnect",
      "LogOut",
    );
    const replaceOneOf = session?.replaceOneOf;

    return h.div.class("contents").children(
      replaceOneOf &&
        ReplaceChoice(h, {
          username,
          profiles: replaceOneOf,
          isBusy,
          error: failureOf(h.reads.session, "Replace"),
        }),
      !patreon &&
        !replaceOneOf &&
        connectNote && [
          // Named, so nobody connects their Patreon to someone else's profile.
          h.button
            .attr("type", "button")
            .disabled(isBusy)
            .on("click", Message.ClickedConnect())
            .class(buttonClass({ variant: isNeeded ? "primary" : "secondary" }))
            .children(`Connect Patreon to ${username}`),
          Note(h, {
            variant: "info",
            title: "Patreon supporter feature",
            children: connectNote,
          }),
        ],
      isNeeded && !replaceOneOf && JoinLink(h, joinLabel),
      patreon && Connected(h, { username, patreon, isBusy }),
      failure && ErrorText(h, failure),
    );
  },
});
