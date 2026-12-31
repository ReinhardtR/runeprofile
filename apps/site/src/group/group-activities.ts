import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { GroupActivity } from "@runeprofile/contract/site/groups";
import { listClass } from "@runeprofile/ui/box";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { NotLoaded, Nothing } from "@runeprofile/ui/nothing";
import { Pages } from "@runeprofile/ui/pages";
import { accountTypeIcon } from "@runeprofile/ui/sprites";
import { TimeAgo } from "@runeprofile/ui/time-ago";
import { tryAgainFor } from "@runeprofile/ui/try-again";

import { FeedPicture } from "../activities/activity-picture.ts";
import { PhraseText } from "../activities/phrases.ts";
import { sentenceAfterName } from "../activities/stories.ts";
import { type ItemAtlasResult, itemAtlasQuery } from "../api/item-atlas.ts";
import { AppRoute } from "../routes.ts";
import { SupporterName } from "../supporter/supporter-name.ts";
import { GetGroupActivities } from "./queries.ts";

/**
 * All of it opens the profile. The link lies over the row and not around it,
 * since there can be links to the wiki in it.
 */
const Row = <M>(
  h: Html.H<M>,
  options: {
    readonly activity: GroupActivity;
    readonly atlas: ItemAtlasResult;
  },
) => {
  const { activity, atlas } = options;
  const { username, accountType, perks } = activity.account;
  const sentence = sentenceAfterName(activity);
  return (
    sentence &&
    h.div
      .key(activity.id)
      .class("relative flex hover:bg-muted/50")
      .children(
        h.a
          .attrs({
            href: AppRoute.Profile.href({ params: { username } }),
            "aria-label": `${username}'s profile`,
          })
          .class("absolute inset-0 rounded-control -outline-offset-2"),
        h.div
          .class(
            "pointer-events-none relative flex min-h-15 min-w-0 flex-1 items-center gap-x-3 px-4 py-2 [&_a]:pointer-events-auto",
          )
          .children(
            h.div
              .class("flex size-9 shrink-0 items-center justify-center")
              .children(FeedPicture(h, { activity, atlas })),
            h.div
              .class(
                "flex min-w-0 flex-1 flex-col gap-x-3 lg:flex-row lg:items-center",
              )
              .children(
                h.div
                  .class(
                    "flex flex-wrap items-center gap-x-1 font-runescape text-game",
                  )
                  .children(
                    h.div
                      .class("flex flex-row items-center gap-x-1.5")
                      .children(
                        GameIcon(h, {
                          src: accountTypeIcon(accountType.key),
                          alt: accountType.name,
                          size: 16,
                          class: "drop-shadow-game",
                        }),
                        SupporterName(h, {
                          username,
                          perks,
                          class: "font-bold solid-text-shadow",
                          key: activity.id,
                        }),
                      ),
                    sentence.map((phrase) => PhraseText(h, phrase)),
                  ),
                TimeAgo(h, activity.createdAt).class(
                  "text-xs text-muted-foreground lg:ml-auto",
                ),
              ),
          ),
      )
  );
};

const TryAgain = tryAgainFor(GetGroupActivities);

const Message = UiSchema.TaggedEnum({ PickedPage: { page: Schema.Finite } });

/** What the members did, a page at a time. */
export const GroupActivities = Html.component({
  name: "GroupActivities",
  props: Schema.Struct({ name: Schema.String, page: Schema.Finite }),
  model: Schema.Null,
  message: Message,
  events: Message,
  queries: {
    atlas: itemAtlasQuery,
    activities: {
      query: GetGroupActivities,
      args: ({ props }) => ({
        params: { name: props.name },
        query: { page: props.page },
      }),
    },
  },
}).make({
  init: () => null,
  update: ($, event) => $.emit(event),
  view: (h) => {
    const { activities, atlas } = h.queries;
    // When only this page failed, the one before it isn't what they asked for.
    const loaded = AsyncResult.isSuccess(activities)
      ? activities.value
      : undefined;
    return h.section.class("flex flex-col gap-y-3").children(
      h.h2.class("text-title").children("Activities"),
      AsyncResult.isFailure(activities) &&
        NotLoaded(
          h,
          "Couldn't load the activity",
          TryAgain(h, { props: { isAsking: activities.waiting } }),
        ),
      loaded &&
        loaded.activities.length > 0 &&
        h.div
          .class(listClass)
          .children(
            loaded.activities.map((activity) => Row(h, { activity, atlas })),
          ),
      loaded &&
        loaded.activities.length === 0 &&
        loaded.total > 0 &&
        Nothing(h, "Nothing on this page"),
      loaded &&
        h.div.class("flex justify-end").children(
          Pages(h, {
            page: loaded.page,
            perPage: loaded.pageSize,
            total: loaded.total,
            onPick: (page) => Message.PickedPage({ page }),
          }),
        ),
    );
  },
});
