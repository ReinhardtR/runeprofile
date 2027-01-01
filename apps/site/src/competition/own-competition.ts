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

import { MoreButton } from "../components/more-button.ts";
import { messageOf } from "../customize/api.ts";
import { LoadingPage } from "../layout/loading-page.ts";
import { AppRoute, ManageCompetitionRoute } from "../routes.ts";
import { CompetitionForm } from "./competition-form.ts";
import { CompetitionLayout } from "./competition-layout.ts";
import { CompetitionView } from "./competition-view.ts";
import {
  DeleteCompetition,
  GetOwnCompetition,
  SetPlayer,
} from "./manage-api.ts";
import { FailedToLoad, NotStaff } from "./not-staff.ts";
import { competitionIn } from "./queries.ts";
import { Ranking } from "./ranking.ts";

const Message = UiSchema.TaggedEnum({
  Opened: { dialog: Schema.Literals(["change", "delete"]) },
  ClosedDialog: {},
  ClickedDelete: { username: Schema.String },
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

const Actions = (h: H, competition: CompetitionPage) => {
  const { id, status } = competition;
  const isOver = status === "provisional" || status === "final";
  return h.div.class("flex flex-wrap gap-2").children(
    h.a
      .attr("href", AppRoute.Competition.href({ params: { id: `${id}` } }))
      .class(buttonClass({ variant: "ghost" }))
      .children("Page to share"),
    !isOver &&
      h.button
        .attr("type", "button")
        .class(buttonClass())
        .on("click", Message.Opened({ dialog: "change" }))
        .children("Change"),
    h.button
      .attr("type", "button")
      .class(buttonClass({ variant: "quietDanger" }))
      .on("click", Message.Opened({ dialog: "delete" }))
      .children("Delete"),
  );
};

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
    dialog: Schema.NullOr(Schema.Literals(["change", "delete"])),
    isBusy: Schema.Boolean,
    problem: Schema.NullOr(Schema.String),
  }),
  message: Message,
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
  init: () => ({ dialog: null, isBusy: false, problem: null }),
  update: ($, message) => {
    const id = Option.getOrElse(competitionIn($.props.route.params), () => 0);
    return Message.match(message, {
      Opened: ({ dialog }) => $.evolve({ dialog, problem: null }),
      ClosedDialog: () => $.evolve({ dialog: null, problem: null }),
      ClickedDelete: ({ username }) =>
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
  view: (h, { dialog, isBusy, problem }) => {
    const title = "Clan competition";
    if (Option.isNone(competitionIn(h.props.route.params))) {
      return CompetitionLayout(h, [NotStaff(h, title)]);
    }
    return AsyncResult.builder(h.queries.own)
      .onSuccess(({ items, more, pages }) => {
        const own = pages[0];
        if (!own) return CompetitionLayout(h, [NotStaff(h, title)]);
        const { username, competition, removed } = own;
        const Problem = () =>
          problem !== null &&
          h.div.key("problem").children(
            Note(h, {
              variant: "danger",
              isAlert: true,
              children: problem,
            }),
          );
        return CompetitionLayout(h, [
          CompetitionView(h, {
            competition,
            listHref: AppRoute.ManageCompetitions.href(),
            actions: [Actions(h, competition)],
            ranking: [
              dialog === null && Problem(),
              TakenOut(h, { username, names: removed, isBusy }),
              Ranking(h, {
                key: "ranking",
                props: {
                  metrics: competition.metrics,
                  players: items,
                  isProvisional: competition.status === "provisional",
                  takingOut: { isDisabled: isBusy },
                },
                onEmit: ({ username: player }) =>
                  Message.SetPlayer({ username, player, isRemoved: true }),
              }),
              MoreButton(h, { more, onClick: Message.RequestedMore() }),
            ],
          }),
          dialog === "change" &&
            CompetitionForm(h, {
              props: { username, competition },
              onEmit: {
                Saved: () => Message.ClosedDialog(),
                Closed: () => Message.ClosedDialog(),
              },
            }),
          dialog === "delete" &&
            ModalForm(h, {
              title: `Delete ${competition.title}?`,
              description:
                "It disappears for everyone, with its ranking. This can't be undone.",
              submit: isBusy ? "Deleting" : "Delete competition",
              isDangerous: true,
              isBusy,
              onSubmit: () => Message.ClickedDelete({ username }),
              onClose: () => Message.ClosedDialog(),
              children: [Problem()],
            }),
        ]);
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
