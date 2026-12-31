import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ActivityType } from "@runeprofile/domain/activity";
import { listClass } from "@runeprofile/ui/box";
import { buttonClass } from "@runeprofile/ui/button";
import { LoaderIcon } from "@runeprofile/ui/icons";
import { NotLoaded, Nothing } from "@runeprofile/ui/nothing";
import { Skeleton } from "@runeprofile/ui/skeleton";
import { TimeAgo } from "@runeprofile/ui/time-ago";
import { TryAgainButton } from "@runeprofile/ui/try-again";

import { FeedPicture } from "../../activities/activity-picture.ts";
import { PhraseText } from "../../activities/phrases.ts";
import { storyOf } from "../../activities/stories.ts";
import { itemAtlasQuery } from "../../api/item-atlas.ts";
import { ListActivities } from "../queries.ts";
import { TypeFilter } from "./type-filter.ts";

const ROW = "flex min-h-15 items-center gap-x-3 px-4 py-2";

const Placeholder = <M>(h: Html.H<M>, index: number) =>
  h.div
    .key(`${index}`)
    .class(ROW)
    .children(
      Skeleton(h).class("size-9 shrink-0"),
      h.div
        .class("flex flex-1 flex-col gap-y-1.5")
        .children(Skeleton(h).class("h-5 w-40"), Skeleton(h).class("h-3 w-16")),
    );

const Message = UiSchema.TaggedEnum({
  PickedTypes: { types: Schema.Array(ActivityType) },
  RequestedMore: {},
  AskedAgain: {},
});

/** Everything a player did, newest first. */
export const ActivityFeed = Html.component({
  name: "ActivityFeed",
  props: Schema.Struct({ username: Schema.String }),
  model: Schema.Struct({ types: Schema.Array(ActivityType) }),
  message: Message,
  queries: {
    atlas: itemAtlasQuery,
    activities: {
      query: ListActivities,
      args: ({ props, model }) => ({
        username: props.username,
        types: model.types,
      }),
      dropPrevious: true,
    },
  },
}).make({
  init: () => ({ types: [] }),
  update: {
    PickedTypes: (_, { types }) => ({ types }),
    RequestedMore: ($) => $.loadMore("activities"),
    AskedAgain: ($) => $.reset("activities"),
  },
  view: (h, { types }) => {
    const { activities, atlas } = h.queries;
    const loaded = Option.getOrUndefined(AsyncResult.value(activities));
    const rows = (loaded?.items ?? []).flatMap((activity) => {
      const sentence = storyOf(activity)?.sentence;
      return sentence ? [{ activity, sentence }] : [];
    });

    const isLoadingMore = loaded?.more._tag === "Loading";

    return h.div.class("flex flex-col gap-y-3 p-4").children(
      h.div.class("flex items-center justify-between").children(
        h.p.class("text-title").children("Activities"),
        TypeFilter(h, {
          props: { selected: types },
          onEmit: ({ types }) => Message.PickedTypes({ types }),
        }),
      ),
      !loaded &&
        activities.waiting &&
        h.div
          .class(listClass)
          .children(
            Array.from({ length: 8 }, (_, index) => Placeholder(h, index)),
          ),
      !activities.waiting &&
        rows.length === 0 &&
        (AsyncResult.isFailure(activities)
          ? NotLoaded(
              h,
              "Couldn't load the activity",
              TryAgainButton(h, { isAsking: false }).on(
                "click",
                Message.AskedAgain(),
              ),
            )
          : Nothing(h, "None tracked yet")),
      rows.length > 0 &&
        h.div.class(listClass).children(
          rows.map(({ activity, sentence }) =>
            h.div
              .key(activity.id)
              .class(ROW)
              .children(
                h.div
                  .class("flex size-9 shrink-0 items-center justify-center")
                  .children(FeedPicture(h, { activity, atlas })),
                h.div
                  .class("flex min-w-0 flex-1 flex-col gap-y-0.5")
                  .children(
                    h.div
                      .class(
                        "flex flex-wrap items-center gap-x-1 font-runescape text-game leading-tight",
                      )
                      .children(
                        sentence.map((phrase) => PhraseText(h, phrase)),
                      ),
                    TimeAgo(h, activity.createdAt).class(
                      "text-xs text-muted-foreground",
                    ),
                  ),
              ),
          ),
        ),
      loaded &&
        loaded.more._tag !== "End" &&
        h.button
          .attr("type", "button")
          .disabled(isLoadingMore)
          .on("click", Message.RequestedMore())
          // The icon has no name.
          .attr("aria-label", isLoadingMore ? "Load more" : undefined)
          .class(buttonClass())
          .children(
            isLoadingMore
              ? LoaderIcon(h).class("size-4 animate-spin")
              : loaded.more._tag === "Failed"
                ? "Couldn't load more. Try again"
                : "Load more",
          ),
    );
  },
});
