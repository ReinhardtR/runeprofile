import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Query, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { ClanSyncs } from "@runeprofile/contract/site/customize";
import { boxClass, listClass } from "@runeprofile/ui/box";
import { buttonClass, linkClass } from "@runeprofile/ui/button";
import { ChevronRightIcon } from "@runeprofile/ui/icons";
import { Loading, NotLoaded } from "@runeprofile/ui/nothing";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";
import { tryAgainFor } from "@runeprofile/ui/try-again";

import { containerClass } from "../layout/container.ts";
import { AppRoute } from "../routes.ts";
import { GetClanSyncs } from "./api.ts";
import { DecideOnSync, Decision } from "./change-clan.ts";
import { Changes } from "./clan-list-changes.ts";
import { listText, renamedText, summaryOf } from "./clan-list-words.ts";
import {
  CustomizeSession,
  SessionMessage,
  failureOf,
  runningIn,
} from "./session.ts";

const Message = UiSchema.TaggedEnum({
  /** With the list that is on the screen. */
  Decided: { id: Schema.Int, decision: Decision },
  Saved: {},
  Failed: { decision: Decision, message: Schema.String },
});
type H = Html.H<typeof Message.Type>;

const TryAgain = tryAgainFor(GetClanSyncs);

/** Someone can have decided in another tab, or a newer list came. */
const LookAgain = Command.make("LookAgain", {}, () =>
  Query.invalidate(GetClanSyncs),
);

const actionOf = (decision: Decision) =>
  decision === "undo" ? "UndoSync" : "DecideOnSync";

const DecideButton = (
  h: H,
  options: {
    readonly id: number;
    readonly decision: Decision;
    readonly label: string;
    readonly isBusy: boolean;
  },
) => {
  const { id, decision, label, isBusy } = options;
  return h.button
    .attr("type", "button")
    .disabled(isBusy)
    .on("click", Message.Decided({ id, decision }))
    .class(
      buttonClass({
        variant: decision === "confirm" ? "primary" : "secondary",
        size: decision === "undo" ? "small" : "normal",
      }),
    )
    .children(label);
};

const Failure = (h: H, text: string | undefined) =>
  text !== undefined &&
  h.p.attr("role", "alert").class("text-danger").children(text);

/** The list of the game that only counts once someone says yes to it. */
const Waiting = (
  h: H,
  options: {
    readonly clanName: string;
    readonly waiting: NonNullable<ClanSyncs["waiting"]>;
    readonly isBusy: boolean;
    readonly failure: string | undefined;
  },
) => {
  const { clanName, waiting, isBusy, failure } = options;
  const { id, by, leavers, rankChanges, renamed } = waiting;
  return h.div.class(containerClass, "pt-6").children(
    h.section
      .class("flex flex-col gap-4 rounded-box border border-mark bg-card p-box")
      .children(
        h.div
          .class("flex flex-col gap-1")
          .children(
            h.h2
              .class("text-title")
              .children(`Is this list of ${clanName} right?`),
            h.p
              .class("text-muted-foreground")
              .children(
                `${by ?? "Someone without a RuneProfile"} sent it from the game `,
                TimeAgo(h, waiting.takenAt),
                `. ${listText(waiting.listed, waiting.notOnRuneProfile)}`,
              ),
          ),
        leavers.length + rankChanges.length === 0
          ? h.p.children("Nobody leaves, and no rank changes.")
          : h.div
              .class("grid items-start gap-4 md:grid-cols-2")
              .children(Changes(h, { changes: waiting, isDone: false })),
        renamed.length > 0 && h.p.children(renamedText(renamed)),
        Failure(h, failure),
        h.div.class("flex flex-wrap gap-2").children(
          DecideButton(h, {
            id,
            decision: "confirm",
            label: "Yes, use this list",
            isBusy,
          }),
          DecideButton(h, {
            id,
            decision: "dismiss",
            label: "Don't use it",
            isBusy,
          }),
        ),
        h.p
          .class("text-xs text-muted-foreground")
          .children(
            "You can undo it. Later lists are used right away, unless many members would leave.",
          ),
      ),
  );
};

const TAGS = { applied: null, dismissed: "Not used", undone: "Undone" };

const Earlier = (
  h: H,
  options: {
    readonly sync: ClanSyncs["history"][number];
    readonly isBusy: boolean;
  },
) => {
  const { sync, isBusy } = options;
  const { id, by, takenAt, status } = sync;
  const tag = TAGS[status];
  const line = [
    h.span
      .class("flex items-center gap-2")
      .children(
        status === "dismissed" ? "Member list" : summaryOf(sync),
        tag !== null && Tag(h, tag),
      ),
    " ",
    h.span
      .class("ml-auto text-xs text-muted-foreground")
      .children(by !== null && `${by}, `, TimeAgo(h, takenAt)),
  ];
  const lineClass = "flex min-h-row flex-wrap items-center gap-x-3 px-3 py-2";
  return status === "dismissed"
    ? h.li.class(lineClass, "pl-10").children(line)
    : h.li.children(
        h.details.class("group").children(
          h.summary
            .class(
              lineClass,
              "cursor-pointer list-none -outline-offset-2 hover:bg-muted/60 [&::-webkit-details-marker]:hidden",
            )
            .children(
              ChevronRightIcon(h).class(
                "size-4 shrink-0 text-faint-foreground transition-transform group-open:rotate-90",
              ),
              line,
            ),
          h.div.class("flex flex-col gap-4 px-3 pt-1 pb-4").children(
            Changes(h, { changes: sync, isDone: true }),
            status === "applied" &&
              h.div.class("flex items-center gap-3").children(
                DecideButton(h, {
                  id,
                  decision: "undo",
                  label: "Undo",
                  isBusy,
                }),
                h.p
                  .class("text-xs text-muted-foreground")
                  .children(
                    "Gives back what they had, except to who synced since. The next list then waits for a yes.",
                  ),
              ),
          ),
        ),
      );
};

/**
 * The list that waits for a yes, or what the last ones changed with a way back.
 * Both stay when their buttons go, or they wouldn't hear that it went well.
 */
export const ClanLists = Html.component({
  name: "ClanLists",
  props: Schema.Struct({
    username: Schema.String,
    clanName: Schema.String,
    show: Schema.Literals(["waiting", "earlier"]),
  }),
  model: Schema.Null,
  message: Message,
  reads: { session: CustomizeSession },
  queries: {
    syncs: {
      query: GetClanSyncs,
      args: ({ props }) => ({ username: props.username }),
    },
  },
  restore: false,
}).make({
  init: () => null,
  update: {
    Decided: ($, { id, decision }) =>
      $.send(
        CustomizeSession,
        SessionMessage.StartedAction({ name: actionOf(decision) }),
      ).run(
        DecideOnSync.make({ username: $.props.username, id, decision }).pipe(
          Command.match({
            onSuccess: () => Message.Saved(),
            onFailure: ({ message }) => Message.Failed({ decision, message }),
          }),
        ),
      ),
    Saved: ($) => $.send(CustomizeSession, SessionMessage.FinishedAction()),
    Failed: ($, { decision, message }) =>
      $.send(
        CustomizeSession,
        SessionMessage.FailedAction({ name: actionOf(decision), message }),
      ).run(LookAgain.make().pipe(Command.asNoop)),
  },
  view: (h) => {
    const { clanName, show } = h.props;
    const { session } = h.reads;
    const isBusy = runningIn(session) !== undefined;
    if (show === "waiting") {
      const syncs = Option.getOrUndefined(AsyncResult.value(h.queries.syncs));
      const failure = failureOf(session, "DecideOnSync");
      // What couldn't be loaded is said where the earlier ones are.
      return h.div
        .class("contents")
        .children(
          syncs?.waiting
            ? Waiting(h, { clanName, waiting: syncs.waiting, isBusy, failure })
            : failure !== undefined &&
                h.div
                  .class(containerClass, "pt-6")
                  .children(Failure(h, failure)),
        );
    }
    return h.section.class(boxClass, "flex flex-col gap-4").children(
      h.h2.class("text-title").children("Members"),
      h.p.class("text-muted-foreground").children(
        `Press "Sync Clan" in the RuneProfile plugin to take out who left ${clanName}, and give everyone the rank they have in the game. `,
        h.a
          .attr(
            "href",
            AppRoute.Clan.href({
              params: { name: clanName },
              search: { tab: "members" },
            }),
          )
          .class(linkClass)
          .children("See the members"),
      ),
      Failure(h, failureOf(session, "UndoSync")),
      AsyncResult.builder(h.queries.syncs)
        .onSuccess(
          ({ history }) =>
            history.length > 0 &&
            h.ul
              .attr("aria-label", "Earlier lists")
              .class(listClass)
              .children(
                history.map((sync) =>
                  Earlier(h, { sync, isBusy }).key(`${sync.id}`),
                ),
              ),
        )
        .onFailure((_, { waiting }) =>
          NotLoaded(
            h,
            "Couldn't load the member lists",
            TryAgain(h, { props: { isAsking: waiting } }),
          ),
        )
        .orElse(() => Loading(h)),
    );
  },
});
