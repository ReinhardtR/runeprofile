import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { MAX_OPEN } from "@runeprofile/domain/competitions";
import { boxClass } from "@runeprofile/ui/box";
import { buttonClass, linkClass } from "@runeprofile/ui/button";
import { Nothing } from "@runeprofile/ui/nothing";
import { TryAgainButton } from "@runeprofile/ui/try-again";

import { MoreButton } from "../components/more-button.ts";
import { LoadingPage } from "../layout/loading-page.ts";
import { AppRoute } from "../routes.ts";
import { CompetitionForm } from "./competition-form.ts";
import { CompetitionLayout } from "./competition-layout.ts";
import { CompetitionList } from "./competition-list.ts";
import { ListOwnCompetitions } from "./manage-api.ts";
import { FailedToLoad, NotStaff } from "./not-staff.ts";

const Message = UiSchema.TaggedEnum({
  ClickedNew: {},
  ClosedForm: {},
  Created: { id: Schema.Finite },
  RequestedMore: {},
  AskedAgain: {},
});

/** Where the owner of a clan and their staff make competitions. */
export const OwnCompetitions = Html.component({
  name: "OwnCompetitions",
  model: Schema.Struct({ isMaking: Schema.Boolean }),
  message: Message,
  queries: {
    competitions: { query: ListOwnCompetitions, args: () => ({}) },
  },
  restore: false,
}).make({
  init: () => ({ isMaking: false }),
  update: {
    ClickedNew: () => ({ isMaking: true }),
    ClosedForm: () => ({ isMaking: false }),
    Created: ($, { id }) =>
      $.set({ isMaking: false }).run(
        Router.push(
          AppRoute,
          AppRoute.ManageCompetition({ params: { id: `${id}` } }),
        ).pipe(Command.asNoop),
      ),
    RequestedMore: ($) => $.loadMore("competitions"),
    AskedAgain: ($) => $.reset("competitions"),
  },
  view: (h, { isMaking }) =>
    AsyncResult.builder(h.queries.competitions)
      .onSuccess(({ items, more, pages }) => {
        const own = pages[0];
        if (!own) {
          return CompetitionLayout(h, [NotStaff(h, "Clan competitions")]);
        }
        const { username, clanName } = own;
        const isFull =
          items.filter(
            ({ status }) => status === "planned" || status === "running",
          ).length >= MAX_OPEN;
        return CompetitionLayout(h, [
          h.div.class("flex flex-col gap-y-5").children(
            h.header
              .class("flex flex-wrap items-end justify-between gap-x-6 gap-y-3")
              .children(
                h.div.children(
                  h.a
                    .attr(
                      "href",
                      AppRoute.Clan.href({
                        params: { name: clanName },
                        search: { tab: "competitions" },
                      }),
                    )
                    .class(linkClass, "font-semibold")
                    .children(clanName),
                  h.h1.class("text-page text-mark").children("Competitions"),
                  h.p
                    .class("text-muted-foreground")
                    .children(`You are logged in as ${username}.`),
                ),
                isFull
                  ? h.p
                      .class("text-muted-foreground")
                      .children(
                        `A clan can have ${MAX_OPEN} planned or running at once.`,
                      )
                  : h.button
                      .attr("type", "button")
                      .class(buttonClass({ variant: "primary" }))
                      .on("click", Message.ClickedNew())
                      .children("New competition"),
              ),
            items.length === 0
              ? h.div.class(boxClass).children(
                  Nothing(h, "No competitions yet", {
                    hint: "Pick skills or bosses, and who gains the most wins.",
                  }),
                )
              : CompetitionList(h, items, (id) =>
                  AppRoute.ManageCompetition.href({ params: { id } }),
                ),
            MoreButton(h, { more, onClick: Message.RequestedMore() }),
            isMaking &&
              CompetitionForm(h, {
                props: { username },
                onEmit: {
                  Saved: ({ id }) => Message.Created({ id }),
                  Closed: () => Message.ClosedForm(),
                },
              }),
          ),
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
      .orElse(() => LoadingPage(h)),
});
