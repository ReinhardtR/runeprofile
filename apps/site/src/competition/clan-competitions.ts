import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { linkClass } from "@runeprofile/ui/button";
import { NotLoaded, Nothing } from "@runeprofile/ui/nothing";
import { Skeleton } from "@runeprofile/ui/skeleton";
import { TryAgainButton } from "@runeprofile/ui/try-again";

import { MoreButton } from "../components/more-button.ts";
import { AppRoute } from "../routes.ts";
import { CompetitionList } from "./competition-list.ts";
import { ListCompetitions } from "./queries.ts";

const Message = UiSchema.TaggedEnum({ RequestedMore: {}, AskedAgain: {} });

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
}).make({
  init: () => null,
  update: {
    RequestedMore: ($) => $.loadMore("competitions"),
    AskedAgain: ($) => $.reset("competitions"),
  },
  view: (h) => {
    const { competitions } = h.queries;
    const loaded = Option.getOrUndefined(AsyncResult.value(competitions));
    if (!loaded) {
      return AsyncResult.isFailure(competitions)
        ? NotLoaded(
            h,
            "Couldn't load the competitions",
            TryAgainButton(h, { isAsking: competitions.waiting }).on(
              "click",
              Message.AskedAgain(),
            ),
          )
        : Skeleton(h).class("h-64 w-full");
    }
    const { items, more } = loaded;
    return h.div
      .class("flex flex-col gap-y-4")
      .children(
        items.length === 0
          ? Nothing(h, "No competitions yet")
          : CompetitionList(h, items, (id) =>
              AppRoute.Competition.href({ params: { id } }),
            ),
        MoreButton(h, { more, onClick: Message.RequestedMore() }),
        h.p
          .class("text-muted-foreground", items.length === 0 && "text-center")
          .children(
            `Are you the owner or staff of ${h.props.name}? `,
            h.a
              .attr("href", AppRoute.ManageCompetitions.href())
              .class(linkClass)
              .children("Run a competition"),
          ),
      );
  },
});
