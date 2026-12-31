import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { listClass } from "@runeprofile/ui/box";
import { buttonClass } from "@runeprofile/ui/button";
import { formatDay } from "@runeprofile/ui/dates";
import { NotLoaded, Nothing } from "@runeprofile/ui/nothing";
import { Skeleton } from "@runeprofile/ui/skeleton";
import { TryAgainButton } from "@runeprofile/ui/try-again";

import { dayEntries, isShown } from "./day-entries.ts";
import { FEED_FILTERS } from "./feed-filters.ts";
import { PlayerDay } from "./player-day.ts";
import { ListClanActivities } from "./queries.ts";

const FeedSkeleton = <M>(h: Html.H<M>) =>
  h.div.children(
    Skeleton(h).class("mb-2 h-4 w-32"),
    h.div
      .class(listClass)
      .children(
        Array.range(1, 8).map((index) =>
          h.div
            .key(`${index}`)
            .class("flex h-15 items-center gap-x-6 px-4")
            .children(
              Skeleton(h).class("h-5 w-32 sm:mr-24"),
              Skeleton(h).class("size-9 max-sm:ml-auto"),
            ),
        ),
      ),
  );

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
            "Couldn't load the activity",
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
      return Nothing(h, "Nothing here yet");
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
            h.h3
              .class("mb-2 text-xs font-semibold text-muted-foreground")
              .children(day),
            h.div.class(listClass).children(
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
          .class(buttonClass(), "w-full")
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
