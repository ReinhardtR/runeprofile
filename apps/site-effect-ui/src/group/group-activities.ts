import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { GroupActivity } from "@runeprofile/contract/site/groups";

import { ActivityPicture } from "../activities/activity-picture.ts";
import { PhraseText } from "../activities/phrases.ts";
import { sentenceAfterName } from "../activities/sentences.ts";
import { type ItemAtlasResult, itemAtlasQuery } from "../api/item-atlas.ts";
import { GameIcon } from "../components/game-icon.ts";
import { Pagination } from "../components/pagination.ts";
import { accountTypeIcon } from "../components/sprites.ts";
import { formatRelativeTime } from "../format/dates.ts";
import { AppRoute } from "../routes.ts";
import { SupporterName } from "../supporter/supporter-name.ts";
import { GetGroupActivities } from "./queries.ts";

const SMALLER: ReadonlySet<string> = new Set([
  "level_up",
  "xp_milestone",
  "kc_milestone",
  "quest_completed",
]);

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
      .class("group relative mt-3 flex")
      .children(
        h.a
          .attrs({
            href: AppRoute.Profile.href({ params: { username } }),
            "aria-label": `${username}'s profile`,
          })
          .class("absolute inset-0 rounded-md"),
        h.div
          .class(
            "pointer-events-none relative flex min-h-16 min-w-0 flex-1 flex-row items-center gap-x-2 overflow-hidden rounded-md border bg-card px-4 py-2 group-hover:border-primary lg:h-16 lg:py-0 [&_a]:pointer-events-auto",
          )
          .children(
            h.div
              .class("flex size-9 flex-row items-center justify-center")
              .children(
                ActivityPicture(h, {
                  activity,
                  atlas,
                  itemSize: 36,
                  iconSize: SMALLER.has(activity.type) ? 26 : 28,
                  class: "drop-shadow-solid-sm",
                }),
              ),
            h.div
              .class("flex flex-1 flex-col gap-x-1 lg:flex-row lg:items-center")
              .children(
                h.div
                  .class(
                    "flex flex-wrap items-center gap-x-1 font-runescape text-lg",
                  )
                  .children(
                    h.div
                      .class("flex flex-row items-center gap-x-1.5")
                      .children(
                        GameIcon(h, {
                          src: accountTypeIcon(accountType.key),
                          alt: accountType.name,
                          size: 16,
                          class: "drop-shadow-solid",
                        }),
                        SupporterName(h, {
                          username,
                          perks,
                          class: "font-bold solid-text-shadow",
                        }),
                      ),
                    sentence.map((phrase) => PhraseText(h, phrase)),
                  ),
                h.span
                  .class(
                    "mt-0.5 text-xs text-muted-foreground lg:ml-auto lg:mt-0",
                  )
                  .children(formatRelativeTime(activity.createdAt)),
              ),
          ),
      )
  );
};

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
    const loaded = Option.getOrUndefined(AsyncResult.value(activities));
    const total = loaded ? Math.ceil(loaded.total / loaded.pageSize) : 0;
    return h.div.class("relative flex flex-col").children(
      h.p.class("font-semibold text-primary").children("Activities"),
      loaded?.activities.map((activity) => Row(h, { activity, atlas })),
      loaded &&
        total > 1 &&
        Pagination(h, {
          page: loaded.page,
          total,
          onPick: (page) => Message.PickedPage({ page }),
        }).class("mt-6 justify-end"),
    );
  },
});
