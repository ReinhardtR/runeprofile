import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { CompetitionPage } from "@runeprofile/contract/site/competitions";
import { listClass } from "@runeprofile/ui/box";
import { buttonClass } from "@runeprofile/ui/button";
import { ModalForm } from "@runeprofile/ui/modal-form";
import { Note } from "@runeprofile/ui/note";
import { TryAgainButton } from "@runeprofile/ui/try-again";

import { Now } from "../browser/now.ts";
import { MoreButton } from "../components/more-button.ts";
import { messageOf } from "../customize/api.ts";
import { LoadingPage } from "../layout/loading-page.ts";
import { AppRoute, ManageCompetitionRoute } from "../routes.ts";
import { CompetitionForm } from "./competition-form.ts";
import { CompetitionLayout } from "./competition-layout.ts";
import { CompetitionTimes } from "./competition-times.ts";
import {
  DeleteCompetition,
  GetOwnCompetition,
  SetPlayer,
} from "./manage-api.ts";
import { ManageLayout } from "./manage-layout.ts";
import { MetricList } from "./metric-list.ts";
import { FailedToLoad, NotStaff } from "./not-staff.ts";
import { competitionIn } from "./queries.ts";
import { Ranking } from "./ranking.ts";
import { Results } from "./results.ts";

const Message = UiSchema.TaggedEnum({
  ClickedDelete: {},
  ClosedDialog: {},
  ConfirmedDelete: { username: Schema.String },
  Deleted: {},
  SetPlayer: {
    username: Schema.String,
    player: Schema.String,
    isRemoved: Schema.Boolean,
  },
  Finished: {},
  Failed: { message: Schema.String },
  RequestedMore: {},
  AskedAgain: {},
});
type H = Html.H<typeof Message.Type>;

const failed = (error: Parameters<typeof messageOf>[0]) =>
  Message.Failed({ message: messageOf(error) });

const Actions = (h: H, { id, title }: CompetitionPage) =>
  [
    h.a
      .attr("href", AppRoute.Competition.href({ params: { id: `${id}` } }))
      .class(buttonClass())
      .children("See the page"),
    h.button
      .attrs({ type: "button", "aria-label": `Delete ${title}` })
      .class(buttonClass({ variant: "quietDanger" }))
      .on("click", Message.ClickedDelete())
      .children("Delete"),
  ] as const;

const TakenOut = (
  h: H,
  options: {
    readonly username: string;
    readonly names: ReadonlyArray<string>;
    readonly isBusy: boolean;
  },
) => {
  const { username, names, isBusy } = options;
  return (
    names.length > 0 &&
    h.section.key("taken-out").children(
      h.h2.class("mb-2 text-title").children("Taken out"),
      h.ul.class(listClass).children(
        names.map((player) =>
          h.li
            .key(player)
            .class("flex min-h-row items-center justify-between px-4 py-1")
            .children(
              player,
              h.button
                .attrs({ type: "button", "aria-label": `Put back ${player}` })
                .disabled(isBusy)
                .class(buttonClass({ variant: "ghost", size: "small" }))
                .on(
                  "click",
                  Message.SetPlayer({ username, player, isRemoved: false }),
                )
                .children("Put back"),
            ),
        ),
      ),
    )
  );
};

/** A competition for the staff of its clan, who can change it here. */
export const OwnCompetition = Html.component({
  name: "OwnCompetition",
  props: Schema.Struct({ route: ManageCompetitionRoute }),
  model: Schema.Struct({
    isDeleting: Schema.Boolean,
    isBusy: Schema.Boolean,
    problem: Schema.NullOr(Schema.String),
  }),
  message: Message,
  reads: { now: Now },
  queries: {
    own: {
      query: GetOwnCompetition,
      args: ({ props }) =>
        Option.getOrUndefined(
          Option.map(competitionIn(props.route.params), (id) => ({ id })),
        ),
    },
  },
  restore: false,
}).make({
  init: () => ({ isDeleting: false, isBusy: false, problem: null }),
  update: ($, message) => {
    const id = Option.getOrElse(competitionIn($.props.route.params), () => 0);
    return Message.match(message, {
      ClickedDelete: () => $.evolve({ isDeleting: true, problem: null }),
      ClosedDialog: () => $.evolve({ isDeleting: false, problem: null }),
      ConfirmedDelete: ({ username }) =>
        $.evolve({ isBusy: true, problem: null }).run(
          DeleteCompetition.make({
            params: { id },
            payload: { username },
          }).pipe(
            Command.match({
              onSuccess: () => Message.Deleted(),
              onFailure: failed,
            }),
          ),
        ),
      Deleted: () =>
        $.run(
          Router.replace(AppRoute, AppRoute.ManageCompetitions()).pipe(
            Command.asNoop,
          ),
        ),
      SetPlayer: ({ username, player, isRemoved }) =>
        $.evolve({ isBusy: true, problem: null }).run(
          SetPlayer.make({
            params: { id },
            payload: { username, player, isRemoved },
          }).pipe(
            Command.match({
              onSuccess: () => Message.Finished(),
              onFailure: failed,
            }),
          ),
        ),
      Finished: () => $.evolve({ isBusy: false }),
      Failed: ({ message }) => $.evolve({ isBusy: false, problem: message }),
      RequestedMore: () => $.loadMore("own"),
      AskedAgain: () => $.reset("own"),
    });
  },
  view: (h, { isDeleting, isBusy, problem }) => {
    const title = "Clan competition";
    const hint = "It can also be that this competition was deleted.";
    if (Option.isNone(competitionIn(h.props.route.params))) {
      return CompetitionLayout(h, [NotStaff(h, title, hint)]);
    }
    return AsyncResult.builder(h.queries.own)
      .onSuccess(({ items, more, pages }) => {
        const own = pages[0];
        if (!own) return CompetitionLayout(h, [NotStaff(h, title, hint)]);
        const { username, competition, removed } = own;
        const { clanName, metrics, status } = competition;
        const isOver = status === "provisional" || status === "final";
        const Problem = () =>
          problem !== null &&
          // Also for who took out someone far down.
          h.div
            .key("problem")
            .class("sticky top-18 z-20 rounded-control bg-background")
            .children(
              Note(h, {
                variant: "danger",
                isAlert: true,
                children: problem,
              }),
            );
        return ManageLayout(h, {
          clanName,
          title: competition.title,
          actions: Actions(h, competition),
          children: [
            isOver
              ? h.div
                  .key("about")
                  .class("flex flex-col gap-y-2.5")
                  .children(
                    CompetitionTimes(h, competition, h.reads.now),
                    MetricList(h, metrics),
                  )
              : CompetitionForm(h, {
                  // Once it starts, less of it can change.
                  key: `form-${status}`,
                  props: { username, clanName, competition, isDisabled: false },
                }),
            status !== "planned" &&
              Results(h, competition, [
                !isDeleting && Problem(),
                TakenOut(h, { username, names: removed, isBusy }),
                items.some(({ formerName }) => formerName !== null) &&
                  h.p
                    .key("names")
                    .class("text-muted-foreground")
                    .children(
                      "Someone here has another name than when they came in. In the game, somebody else can take a name that got free. Take them out if it isn't the same player.",
                    ),
                Ranking(h, {
                  key: "ranking",
                  props: {
                    metrics,
                    players: items,
                    isProvisional: status === "provisional",
                    takingOut: { isDisabled: isBusy },
                  },
                  onEmit: ({ username: player }) =>
                    Message.SetPlayer({ username, player, isRemoved: true }),
                }),
                MoreButton(h, { more, onClick: Message.RequestedMore() }),
              ]),
            isDeleting &&
              ModalForm(h, {
                title: `Delete ${competition.title}?`,
                description:
                  "It's gone for good then, for everyone, with its ranking. This can't be undone.",
                submit: isBusy ? "Deleting" : "Delete for good",
                isDangerous: true,
                isBusy,
                onSubmit: () => Message.ConfirmedDelete({ username }),
                onClose: () => Message.ClosedDialog(),
                children: [Problem()],
              }),
          ],
        });
      })
      .onFailure((_, failure) =>
        CompetitionLayout(h, [
          FailedToLoad(
            h,
            failure,
            TryAgainButton(h, { isAsking: failure.waiting }).on(
              "click",
              Message.AskedAgain(),
            ),
          ),
        ]),
      )
      .orElse(() => LoadingPage(h));
  },
});
