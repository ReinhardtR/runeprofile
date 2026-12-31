import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ActivityType } from "@runeprofile/domain/activity";
import {
  MAX_SKILL_XP,
  getAchievementDiaryAreaName,
  getAchievementDiaryTierName,
  getCombatAchievementTaskByIndex,
  getKcBossName,
  getQuestById,
} from "@runeprofile/runescape";

import {
  ActivityPicture,
  itemName,
  tierName,
} from "../../activities/activity-picture.ts";
import { Activity } from "../../activities/activity.ts";
import {
  type Phrase,
  PhraseText,
  linked,
  thing,
} from "../../activities/phrases.ts";
import { itemAtlasQuery } from "../../api/item-atlas.ts";
import { buttonClass } from "../../components/button.ts";
import { LoaderIcon } from "../../components/icons.ts";
import { formatRelativeTime } from "../../format/dates.ts";
import { abbreviated, withCommas } from "../../format/numbers.ts";
import { ListActivities } from "../queries.ts";
import { TypeFilter } from "./type-filter.ts";

const GRANDMASTER = 6;

type Sentence = ReadonlyArray<Phrase>;

const sentenceOf = Activity.match({
  new_item_obtained: ({ data }): Sentence => [
    "Obtained",
    linked(itemName(data.itemId)),
  ],
  level_up: ({ data: { name, level } }): Sentence => [
    "Reached level",
    thing(`${level} in ${name}`),
  ],
  xp_milestone: ({ data: { name, xp } }): Sentence => [
    "Reached",
    {
      thing: `${abbreviated(xp)} XP in ${name}`,
      isMilestone: xp >= MAX_SKILL_XP,
    },
  ],
  kc_milestone: ({ data: { boss, kc } }): Sentence => [
    kc === 1 ? "Got" : "Reached",
    thing(
      `${kc === 1 ? "first" : withCommas(kc)} KC at ${getKcBossName(boss)}`,
    ),
  ],
  achievement_diary_tier_completed: ({ data: { areaId, tier } }): Sentence => {
    const area = getAchievementDiaryAreaName(areaId) ?? "Unknown";
    const name = getAchievementDiaryTierName(tier) ?? "Unknown";
    return ["Completed the", thing(`${name} diary in ${area}`)];
  },
  combat_achievement_tier_completed: (): Sentence | undefined => undefined,
  combat_achievement_tier_reached: ({ data: { tierId } }): Sentence => [
    "Reached the",
    {
      thing: `${tierName(tierId)} Combat Achievement Tier`,
      isMilestone: tierId === GRANDMASTER,
    },
  ],
  combat_achievement_task_completed: ({ data: { taskIndex } }): Sentence => [
    "Completed",
    thing(getCombatAchievementTaskByIndex(taskIndex)?.name ?? "Unknown Task"),
  ],
  quest_completed: ({ data: { questId } }): Sentence => {
    const quest = getQuestById(questId);
    return ["Completed", quest ? linked(quest.name) : thing("Unknown")];
  },
  maxed: (): Sentence => [{ thing: "Maxed", isMilestone: true }, "all skills."],
  pet_obtained: ({ data: { itemId, count } }): Sentence => [
    count > 1 ? "Received a duplicate pet" : "Received a new pet",
    linked(itemName(itemId)),
    ...(count > 1 ? [thing(`(x${count})`)] : []),
  ],
  valuable_drop: ({ data: { value }, itemName }): Sentence => [
    "Received",
    itemName ? linked(itemName) : "a valuable drop",
    "worth",
    thing(`${withCommas(value)} gp`),
  ],
});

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
