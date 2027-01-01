import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { MAX_OPEN } from "@runeprofile/domain/competitions";
import { boxClass } from "@runeprofile/ui/box";
import { buttonClass } from "@runeprofile/ui/button";
import { PlusIcon } from "@runeprofile/ui/icons";
import { NotLoaded, Nothing } from "@runeprofile/ui/nothing";
import { Skeleton } from "@runeprofile/ui/skeleton";
import { TryAgainButton } from "@runeprofile/ui/try-again";

import { Now } from "../browser/now.ts";
import { AppRoute } from "../routes.ts";
import { CompetitionOverview } from "./competition-overview.ts";
import { ListOwnCompetitions } from "./manage-api.ts";
import { PausedNote } from "./paused-note.ts";

const Message = UiSchema.TaggedEnum({ RequestedMore: {}, AskedAgain: {} });

const hrefOf = (id: string) =>
  AppRoute.ManageCompetition.href({ params: { id } });

/** The competitions of a clan, for its staff. */
export const OwnCompetitions = Html.component({
  name: "OwnCompetitions",
  model: Schema.Null,
  message: Message,
  queries: {
    competitions: { query: ListOwnCompetitions, args: () => ({}) },
  },
  reads: { now: Now },
})
  .make({
    init: () => null,
    update: {
      RequestedMore: ($) => $.loadMore("competitions"),
      AskedAgain: ($) => $.reset("competitions"),
    },
    view: (h) => {
      const asked = h.queries.competitions;
      const loaded = Option.getOrUndefined(AsyncResult.value(asked));
      if (!loaded) {
        return AsyncResult.isFailure(asked)
          ? NotLoaded(
              h,
              "Couldn't load the competitions",
              TryAgainButton(h, { isAsking: asked.waiting }).on(
                "click",
                Message.AskedAgain(),
              ),
            )
          : Skeleton(h).class("h-64 w-full");
      }
      const { items, more, pages } = loaded;
      const own = pages[0];
      const open = own?.open ?? [];
      const competitions = [...open, ...items];
      const isPaused = own?.isPaused === true;
      return h.div.class("flex flex-col gap-y-7").children(
        isPaused
          ? h.div.key("paused").children(PausedNote(h))
          : h.div
              .key("new")
              .class(
                "flex flex-wrap items-center justify-between gap-x-6 gap-y-3",
              )
              .children(
                h.p
                  .class("text-muted-foreground")
                  .children(
                    open.length >= MAX_OPEN
                      ? `A clan can have ${MAX_OPEN} planned or running at once. You can make a new one when one of these is over.`
                      : "Everyone in the clan takes part, and who gains the most wins.",
                  ),
                open.length < MAX_OPEN &&
                  h.a
                    .attr("href", AppRoute.NewCompetition.href())
                    .class(buttonClass({ variant: "primary" }))
                    .children(PlusIcon(h).class("size-4"), "New competition"),
              ),
        competitions.length === 0 &&
          h.div
            .key("nothing")
            .class(boxClass)
            .children(
              Nothing(h, "No competitions yet", {
                hint: "Pick skills or bosses, and how long it takes.",
              }),
            ),
        CompetitionOverview(h, {
          competitions,
          now: h.reads.now,
          hrefOf,
          action: "Manage",
          more,
          onMore: Message.RequestedMore(),
        }),
      );
    },
  })
  .pipe(Component.provide([Now]));
