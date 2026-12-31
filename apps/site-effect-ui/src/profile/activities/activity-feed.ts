import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ActivityType } from "@runeprofile/domain/activity";

import { ActivityPicture } from "../../activities/activity-picture.ts";
import { PhraseText } from "../../activities/phrases.ts";
import { sentenceOf } from "../../activities/sentences.ts";
import { itemAtlasQuery } from "../../api/item-atlas.ts";
import { buttonClass } from "../../components/button.ts";
import { LoaderIcon } from "../../components/icons.ts";
import { formatRelativeTime } from "../../format/dates.ts";
import { ListActivities } from "../queries.ts";
import { TypeFilter } from "./type-filter.ts";

const ROW =
  "mt-3 flex min-h-16 flex-row items-center gap-x-2 rounded-md border bg-card px-4 py-2.5";

const Placeholder = <M>(h: Html.H<M>, index: number) =>
  h.div
    .key(`${index}`)
    .class(ROW)
    .children(
      h.div.class("size-9 shrink-0 animate-pulse rounded-sm bg-accent"),
      h.div
        .class("flex flex-1 flex-col gap-y-1.5")
        .children(
          h.div.class("h-5 w-40 animate-pulse rounded-md bg-accent"),
          h.div.class("h-3 w-16 animate-pulse rounded-md bg-accent"),
        ),
    );

const Message = UiSchema.TaggedEnum({
  PickedTypes: { types: Schema.Array(ActivityType) },
  RequestedMore: {},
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
  },
  view: (h, { types }) => {
    const { activities, atlas } = h.queries;
    const loaded = Option.getOrUndefined(AsyncResult.value(activities));
    const rows = (loaded?.items ?? []).flatMap((activity) => {
      const sentence = sentenceOf(activity);
      return sentence ? [{ activity, sentence }] : [];
    });

    return h.div.class("relative flex flex-col p-4").children(
      h.div.class("mb-1 flex items-center justify-between").children(
        h.p.class("font-semibold text-primary").children("Activities"),
        TypeFilter(h, {
          props: { selected: types },
          onEmit: ({ types }) => Message.PickedTypes({ types }),
        }),
      ),
      !loaded &&
        activities.waiting &&
        Array.from({ length: 8 }, (_, index) => Placeholder(h, index)),
      !activities.waiting &&
        rows.length === 0 &&
        h.p
          .class("py-12 text-center font-runescape text-xl text-osrs-gray")
          .children("None tracked yet"),
      rows.map(({ activity, sentence }) =>
        h.div
          .key(activity.id)
          .class(ROW)
          .children(
            h.div
              .class("flex size-9 shrink-0 items-center justify-center")
              .children(
                ActivityPicture(h, {
                  activity,
                  atlas,
                  itemSize: 36,
                  iconSize: 28,
                  class: "drop-shadow-solid-sm",
                }),
              ),
            h.div
              .class("flex min-w-0 flex-1 flex-col gap-y-0.5")
              .children(
                h.div
                  .class(
                    "flex flex-wrap items-center gap-x-1 font-runescape text-lg leading-tight",
                  )
                  .children(sentence.map((phrase) => PhraseText(h, phrase))),
                h.span
                  .class("text-xs text-muted-foreground")
                  .children(formatRelativeTime(activity.createdAt)),
              ),
          ),
      ),
      loaded &&
        loaded.more._tag !== "End" &&
        h.button
          .attr("type", "button")
          .disabled(activities.waiting)
          .on("click", Message.RequestedMore())
          .class(buttonClass({ variant: "outline" }), "mt-4")
          .children(
            activities.waiting
              ? LoaderIcon(h).class("size-4 animate-spin")
              : "Load more",
          ),
    );
  },
});
