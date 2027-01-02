import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { linkClass } from "@runeprofile/ui/button";
import { NotLoaded, Nothing } from "@runeprofile/ui/nothing";
import { Skeleton } from "@runeprofile/ui/skeleton";
import { TryAgainButton } from "@runeprofile/ui/try-again";

import { Now, nowIfKnown } from "../browser/now.ts";
import { AppRoute } from "../routes.ts";
import { CompetitionOverview } from "./competition-overview.ts";
import { ListCompetitions } from "./queries.ts";

const Message = UiSchema.TaggedEnum({ RequestedMore: {}, AskedAgain: {} });

const hrefOf = (id: string) => AppRoute.Competition.href({ params: { id } });

/** The competitions of a clan, on their page. */
export const ClanCompetitions = Html.component({
  name: "ClanCompetitions",
  props: Schema.Struct({ name: Schema.String }),
  model: Schema.Null,
  message: Message,
  queries: {
    competitions: {
      query: ListCompetitions,
      args: ({ props: { name } }) => ({ name }),
    },
  },
  reads: { now: nowIfKnown },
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
      const competitions = [...(pages[0]?.open ?? []), ...items];
      const isNothing = competitions.length === 0;
      return h.div.class("flex flex-col gap-y-7").children(
        isNothing &&
          Nothing(h, "No competitions yet", {
            hint: "The owner of a clan and their staff can make one.",
          }),
        CompetitionOverview(h, {
          competitions,
          now: h.reads.now ?? null,
          hrefOf,
          action: "See the ranking",
          more,
          onMore: Message.RequestedMore(),
        }),
        h.p
          .key("staff")
          .class("text-muted-foreground", isNothing && "text-center")
          .children(
            `Are you the owner or staff of ${h.props.name}? `,
            h.a
              .attr("href", AppRoute.ManageCompetitions.href())
              .class(linkClass)
              .children("Run a competition"),
          ),
      );
    },
  })
  .pipe(Component.provide([Now]));
