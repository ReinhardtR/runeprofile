import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Query, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { ClanSyncs } from "@runeprofile/contract/site/customize";
import { boxClass, listClass } from "@runeprofile/ui/box";
import { buttonClass } from "@runeprofile/ui/button";
import { ModalForm } from "@runeprofile/ui/modal-form";
import { Loading, NotLoaded, Nothing } from "@runeprofile/ui/nothing";
import { formatNumber } from "@runeprofile/ui/numbers";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";
import { tryAgainFor } from "@runeprofile/ui/try-again";

import { clock } from "../browser/clock.ts";
import { GetMembersWithoutProfile } from "../clan/queries.ts";
import { GetOwnMembers } from "../competition/manage-api.ts";
import { GetClanSyncs } from "./api.ts";
import { DecideOnSync, Decision } from "./change-clan.ts";
import { Changes } from "./clan-list-changes.ts";
import { newNamesText, renamedText, summaryOf } from "./clan-list-words.ts";
import { type MembersByName, byName } from "./member-name.ts";
import {
  CustomizeSession,
  SessionMessage,
  failureOf,
  runningIn,
} from "./session.ts";

const Message = UiSchema.TaggedEnum({
  /** While we look up who has another name. */
  Ticked: {},
  /** With the list that is on the screen. */
  Decided: { id: Schema.Int, decision: Decision },
  ClickedUndo: { id: Schema.Int },
  ClosedDialog: {},
  Saved: {},
  Failed: { decision: Decision, message: Schema.String },
});
type H = Html.H<typeof Message.Type>;

const TryAgain = tryAgainFor(GetClanSyncs);

/** Someone can have decided in another tab, or a newer list came. */
const LookAgain = Command.make("LookAgain", {}, () =>
  Query.invalidate(GetClanSyncs),
);

/** With the members, as a list can be used by itself now. */
const LookWhileChecking = Command.make("LookWhileChecking", {}, () =>
  Query.invalidate(GetClanSyncs, GetOwnMembers, GetMembersWithoutProfile),
);

const actionOf = (decision: Decision) =>
  decision === "undo" ? "UndoSync" : "DecideOnSync";

const Decide = (h: H, id: number, decision: Decision, isBusy: boolean) =>
  h.button
    .attr("type", "button")
    .disabled(isBusy)
    .on("click", Message.Decided({ id, decision }));

const Failure = (h: H, text: string | undefined) =>
  text !== undefined &&
  h.p.key("failure").attr("role", "alert").class("text-danger").children(text);

const Count = (h: H, label: string, count: number, color: string) =>
  h.div
    .key(label)
    .children(
      h.dt.class("text-xs text-muted-foreground").children(label),
      h.dd
        .class("text-page tabular-nums", count > 0 && color)
        .children(formatNumber(count)),
    );

interface Shown {
  readonly members: MembersByName;
  readonly isBusy: boolean;
  readonly failure: string | undefined;
}

/** A new list, while we look up who has another name. */
const Checking = (h: H, { by, takenAt }: NonNullable<ClanSyncs["checking"]>) =>
  h.section
    .key("checking")
    .attr("role", "status")
    .class("rounded-box border border-border bg-card p-box")
    .children(
      h.h2.class("text-title").children("New member list"),
      h.p
        .class("text-muted-foreground")
        .children(
          `${by ?? "Someone without a RuneProfile"} sent it from the game `,
          TimeAgo(h, takenAt),
          ". We're looking up if the members who aren't on it have a new name. That takes a few minutes.",
        ),
    );

/** The list of the game that only counts once someone says yes to it. */
const Waiting = (
  h: H,
  waiting: NonNullable<ClanSyncs["waiting"]>,
  options: Shown & { readonly clanName: string },
) => {
  const { clanName, members, isBusy, failure } = options;
  const { id, by, leavers, rankChanges, renamed, newNames } = waiting;
  return h.section
    .key("waiting")
    .class("flex flex-col gap-5 rounded-box border border-mark bg-card p-box")
    .children(
      h.div.children(
        h.h2.class("text-title").children(`New member list of ${clanName}`),
        h.p
          .class("text-muted-foreground")
          .children(
            `${by ?? "Someone without a RuneProfile"} sent it from the game `,
            TimeAgo(h, waiting.takenAt),
            ".",
          ),
      ),
      h.dl
        .class("grid grid-cols-2 gap-x-11 gap-y-4 sm:flex sm:flex-wrap")
        .children(
          Count(h, "In the clan", waiting.listed, "text-mark"),
          Count(h, "Leave", leavers.length, "text-danger"),
          Count(h, "New rank", rankChanges.length, "text-mark"),
          Count(h, "No RuneProfile", waiting.notOnRuneProfile, ""),
        ),
      Changes(h, { id, changes: waiting, isDone: false, members }),
      renamed.length > 0 &&
        h.p
          .key("renamed")
          .class("text-muted-foreground")
          .children(renamedText(renamed)),
      newNames.length > 0 &&
        h.p
          .key("new-names")
          .class("text-muted-foreground")
          .children(newNamesText(newNames)),
      Failure(h, failure),
      h.div
        .key("decide")
        .class("flex flex-wrap items-center gap-x-3 gap-y-2")
        .children(
          Decide(h, id, "confirm", isBusy)
            .class(buttonClass({ variant: "primary" }))
            .children("Use this list"),
          Decide(h, id, "dismiss", isBusy)
            .class(buttonClass())
            .children("Don't use it"),
          h.span.class("text-muted-foreground").children("You can undo it."),
        ),
    );
};

const TAGS = { applied: null, dismissed: "Not used", undone: "Undone" };

const undoText = ({ leavers, rankChanges }: ClanSyncs["history"][number]) =>
  [
    leavers.length > 0 && "Who left comes back.",
    rankChanges.length > 0 && "Ranks go back to what they were.",
    "Nothing changes for who synced since.",
    leavers.length > 0 &&
      "Staff who left lost that role, and have to be picked again.",
    "The next list from the game then waits for a yes.",
  ]
    .filter((text) => text !== false)
    .join(" ");

const UndoButton = (h: H, id: number, isBusy: boolean) =>
  h.button
    .key("undo")
    .attr("type", "button")
    .class("font-semibold text-link hover:underline disabled:opacity-50")
    .disabled(isBusy)
    .on("click", Message.ClickedUndo({ id }))
    .children("Undo");

const Earlier = (
  h: H,
  sync: ClanSyncs["history"][number],
  options: Omit<Shown, "failure"> & {
    /** The last one that was used can be undone without looking at it. */
    readonly isLast: boolean;
  },
) => {
  const { members, isBusy, isLast } = options;
  const { id, by, takenAt, status } = sync;
  const tag = TAGS[status];
  const isUsed = status === "applied";
  const hasDetails = status !== "dismissed";
  const line = [
    h.span
      .class("flex flex-wrap items-center gap-x-2")
      .children(
        h.span
          .class("font-semibold")
          .children(hasDetails ? summaryOf(sync) : "Member list"),
        tag !== null && Tag(h, tag),
      ),
    " ",
    h.span
      .class(
        "text-muted-foreground max-md:col-start-1 max-md:row-start-2 max-md:text-xs",
      )
      .children(by !== null && `${by}, `, TimeAgo(h, takenAt)),
  ];
  const lineClass =
    "grid min-h-13 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2 md:grid-cols-[minmax(0,1fr)_14rem_7rem]";
  return h.li
    .key(`${id}`)
    .class("relative")
    .children(
      hasDetails
        ? h.details
            .key("details")
            .class("group")
            .children(
              h.summary
                .class(
                  lineClass,
                  "cursor-pointer list-none -outline-offset-2 hover:bg-muted/60 [&::-webkit-details-marker]:hidden",
                )
                .children(
                  line,
                  " ",
                  h.span
                    .class(
                      "text-right font-semibold text-link max-md:row-span-2",
                    )
                    .children(
                      h.span.class("group-open:hidden").children("See it"),
                      h.span.class("hidden group-open:inline").children("Hide"),
                    ),
                ),
              h.div
                .class("flex flex-col gap-4 px-4 pt-1 pb-4")
                .children(
                  Changes(h, { id, changes: sync, isDone: true, members }),
                  isUsed &&
                    !isLast &&
                    UndoButton(h, id, isBusy).class("self-start"),
                ),
            )
        : h.div.key("line").class(lineClass).children(line),
      isUsed &&
        isLast &&
        UndoButton(h, id, isBusy).class("absolute top-0 right-20 h-13 px-1"),
    );
};

/** The list that waits for a yes, and what the last ones changed. */
export const ClanLists = Html.component({
  name: "ClanLists",
  props: Schema.Struct({
    username: Schema.String,
    clanName: Schema.String,
    /** It stays when it isn't, or it wouldn't hear that it went well. */
    isOpen: Schema.Boolean,
  }),
  model: Schema.Struct({ undoing: Schema.NullOr(Schema.Int) }),
  message: Message,
  reads: { session: CustomizeSession },
  queries: {
    syncs: {
      query: GetClanSyncs,
      args: ({ props }) => ({ username: props.username }),
    },
    members: {
      query: GetOwnMembers,
      args: ({ props: { clanName } }) => ({ clanName }),
    },
  },
  restore: false,
}).make({
  init: () => ({ undoing: null }),
  update: {
    Ticked: ($) => $.run(LookWhileChecking.make().pipe(Command.asNoop)),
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
    ClickedUndo: ($, { id }) =>
      $.evolve({ undoing: id }).send(
        CustomizeSession,
        // So it doesn't open with what went wrong before.
        SessionMessage.FinishedAction(),
      ),
    ClosedDialog: ($) => $.evolve({ undoing: null }),
    Saved: ($) =>
      $.evolve({ undoing: null }).send(
        CustomizeSession,
        SessionMessage.FinishedAction(),
      ),
    Failed: ($, { decision, message }) =>
      $.send(
        CustomizeSession,
        SessionMessage.FailedAction({ name: actionOf(decision), message }),
      ).run(LookAgain.make().pipe(Command.asNoop)),
  },
  subscriptions: ({ queries }) =>
    Option.getOrUndefined(AsyncResult.value(queries.syncs))?.checking
      ? [clock("20 seconds", () => Message.Ticked())]
      : [],
  view: (h, { undoing }) => {
    const { clanName, isOpen } = h.props;
    const { session } = h.reads;
    const isBusy = runningIn(session) !== undefined;
    const failure = failureOf(session, "DecideOnSync");
    const known = Option.getOrUndefined(AsyncResult.value(h.queries.members));
    const members = byName(known?.members);
    return h.div.children(
      isOpen &&
        AsyncResult.builder(h.queries.syncs)
          .onSuccess(({ checking, waiting, history }) => {
            const last = Array.findFirst(
              history,
              ({ status }) => status === "applied",
            );
            const asked = history.find(
              ({ id, status }) => id === undoing && status === "applied",
            );
            const problem = Failure(h, failureOf(session, "UndoSync"));
            return h.div.class("flex flex-col gap-7").children(
              checking && Checking(h, checking),
              waiting
                ? Waiting(h, waiting, { clanName, members, isBusy, failure })
                : Failure(h, failure),
              h.section.key("earlier").children(
                h.h2.class("text-title").children("Earlier lists"),
                h.p
                  .class("mb-3 text-muted-foreground")
                  .children(
                    'Press "Sync Clan" in the RuneProfile plugin to send a new one. Who left the clan goes, and everyone gets the rank they have in the game.',
                  ),
                asked === undefined && problem,
                history.length === 0
                  ? h.div
                      .key("nothing")
                      .class(boxClass)
                      .children(Nothing(h, "No lists yet"))
                  : h.ul
                      .key("lists")
                      .attr("aria-label", "Earlier lists")
                      .class(listClass)
                      .children(
                        history.map((sync) =>
                          Earlier(h, sync, {
                            members,
                            isBusy,
                            isLast: Option.contains(last, sync),
                          }),
                        ),
                      ),
              ),
              asked !== undefined &&
                ModalForm(h, {
                  title: "Undo this member list?",
                  description: undoText(asked),
                  submit: isBusy ? "Undoing" : "Undo it",
                  isBusy,
                  onSubmit: () =>
                    Message.Decided({ id: asked.id, decision: "undo" }),
                  onClose: () => Message.ClosedDialog(),
                  children: [problem],
                }),
            );
          })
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
