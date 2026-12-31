import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { buttonClass } from "../components/button.ts";
import { Skeleton } from "../components/skeleton.ts";
import { NotLoaded, TryAgainButton } from "../components/try-again.ts";
import { formatDay } from "../format/dates.ts";
import { dayEntries, isShown } from "./day-entries.ts";
import { FEED_FILTERS } from "./feed-filters.ts";
import { PlayerDay } from "./player-day.ts";
import { ListClanActivities } from "./queries.ts";

const CARD = "divide-y divide-border/60 rounded-md border bg-card";

export const FeedSkeleton = <M>(h: Html.H<M>) =>
  h.div.children(
    Skeleton(h).class("mb-2 h-4 w-32"),
    h.div
      .class(CARD)
      .children(
        Array.range(1, 8).map((index) =>
          h.div
            .key(`${index}`)
            .class("flex h-[60px] items-center gap-x-6 px-4")
            .children(
              Skeleton(h).class("h-5 w-32 sm:mr-24"),
              Skeleton(h).class("size-9 max-sm:ml-auto"),
            ),
        ),
      ),
  );

const Notice = <M>(h: Html.H<M>, text: string) =>
  h.p.class("py-16 text-center text-sm text-muted-foreground").children(text);

const Message = UiSchema.TaggedEnum({ RequestedMore: {}, AskedAgain: {} });

/** What the clan did: a card per day, in it a row per player. */
export const Feed = Html.component({
  name: "Feed",
  props: Schema.Struct({
    name: Schema.String,
    filter: Schema.optional(Schema.Literals(Struct.keys(FEED_FILTERS))),
  }),
  model: Schema.Null,
  message: Message,
  queries: {
    feed: {
      query: ListClanActivities,
      args: ({ props: { name, filter } }) => ({
        name,
        types: filter ? FEED_FILTERS[filter].types : [],
      }),
      dropPrevious: true,
    },
  },
}).make({
  init: () => null,
  update: {
    RequestedMore: ($) => $.loadMore("feed"),
    AskedAgain: ($) => $.reset("feed"),
  },
  view: (h) => {
    const { feed } = h.queries;
    const loaded = Option.getOrUndefined(AsyncResult.value(feed));
    if (!loaded) {
      return AsyncResult.isFailure(feed)
        ? NotLoaded(
            h,
            "Couldn't load the activity.",
            TryAgainButton(h, { isAsking: feed.waiting }).on(
              "click",
              Message.AskedAgain(),
            ),
          )
        : FeedSkeleton(h);
    }
    const activities = loaded.items.filter(isShown);
    const hasMore = loaded.more._tag !== "End";
    if (activities.length === 0 && !hasMore) {
      return Notice(h, "Nothing here yet.");
    }
    const days = Map.groupBy(activities, ({ createdAt }) =>
      formatDay(createdAt),
    );
    return h.div.children(
      [...days].map(([day, activities]) =>
        h.section
          .key(day)
          .class("mb-6")
          .children(
            h.h3.class("mb-2 text-xs text-muted-foreground").children(day),
            h.div.class(CARD).children(
              [
                ...Map.groupBy(activities, ({ account }) => account.username),
              ].map(
                ([username, activities]) =>
                  Array.isArrayNonEmpty(activities) &&
                  dayEntries(activities).length > 0 &&
                  PlayerDay(h, {
                    key: `${day} ${username}`,
                    props: { activities },
                  }),
              ),
            ),
          ),
      ),
      hasMore &&
        h.button
          .attr("type", "button")
          .disabled(loaded.more._tag === "Loading")
          .on("click", Message.RequestedMore())
          .class(buttonClass({ variant: "outline" }), "w-full")
          .children(
            loaded.more._tag === "Loading"
              ? "Loading..."
              : loaded.more._tag === "Failed"
                ? "Couldn't load more. Try again"
                : "Show more",
          ),
    );
  },
});
