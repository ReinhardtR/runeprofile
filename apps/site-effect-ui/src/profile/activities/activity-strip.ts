import { Schema } from "effect";
import { Html } from "effect/ui/html";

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
import { type Phrase, PhraseText, thing } from "../../activities/phrases.ts";
import { itemAtlasQuery } from "../../api/item-atlas.ts";
import { newTab, wikiUrl } from "../../components/external-links.ts";
import { Panel } from "../../components/panel.ts";
import { Tips } from "../../components/tips.ts";
import { formatRelativeTime } from "../../format/dates.ts";
import { abbreviated, withCommas } from "../../format/numbers.ts";
import { PanelTheme } from "../../supporter/cosmetics.ts";

interface Story {
  /** Under the picture. Left out when the picture says it all. */
  readonly label?: string;
  readonly sentence: ReadonlyArray<Phrase>;
  readonly note?: string | undefined;
  readonly wikiPage?: string | undefined;
  readonly isMilestone?: boolean;
}

const GRANDMASTER = 6;

const storyOf = Activity.match({
  new_item_obtained: ({ data }): Story => ({
    sentence: [itemName(data.itemId)],
    wikiPage: itemName(data.itemId),
  }),
  level_up: ({ data: { name, level } }): Story => ({
    label: `Lvl. ${level}`,
    sentence: ["Reached level ", thing(`${level}`), " in ", thing(name)],
  }),
  xp_milestone: ({ data: { name, xp } }): Story => ({
    label: abbreviated(xp),
    sentence: ["Reached ", thing(abbreviated(xp)), " XP in ", thing(name)],
    isMilestone: xp >= MAX_SKILL_XP,
  }),
  kc_milestone: ({ data: { boss, kc } }): Story => ({
    label: `${abbreviated(kc)} KC`,
    sentence: [
      kc === 1 ? "Got " : "Reached ",
      thing(kc === 1 ? "first" : withCommas(kc)),
      " KC at ",
      thing(getKcBossName(boss)),
    ],
  }),
  achievement_diary_tier_completed: ({ data: { areaId, tier } }): Story => {
    const area = getAchievementDiaryAreaName(areaId) ?? "Unknown";
    const name = getAchievementDiaryTierName(tier) ?? "Unknown";
    return {
      label: name,
      sentence: ["Completed the ", thing(`${area} ${name}`), " Diary"],
    };
  },
  combat_achievement_tier_completed: (): Story | undefined => undefined,
  combat_achievement_tier_reached: ({ data: { tierId } }): Story => ({
    label: tierId === GRANDMASTER ? "GM" : tierName(tierId),
    sentence: [
      "Reached the ",
      thing(tierName(tierId)),
      " Combat Achievement Tier",
    ],
    isMilestone: tierId === GRANDMASTER,
  }),
  combat_achievement_task_completed: ({ data: { taskIndex } }): Story => {
    const task = getCombatAchievementTaskByIndex(taskIndex);
    return {
      label: "Task",
      sentence: ["Completed ", thing(task?.name ?? "Unknown Task")],
      note: task?.description,
    };
  },
  quest_completed: ({ data: { questId } }): Story => {
    const quest = getQuestById(questId);
    const points = quest?.points ?? 0;
    return {
      label: `${points} ${points === 1 ? "pt" : "pts"}`,
      sentence: ["Completed ", thing(quest?.name ?? "Unknown")],
      wikiPage: quest?.name,
    };
  },
  maxed: (): Story => ({
    label: "Maxed",
    sentence: ["Max Total Level"],
    isMilestone: true,
  }),
  pet_obtained: ({ data: { itemId, count } }): Story => ({
    label: count > 1 ? `Pet x${count}` : "Pet",
    sentence: [
      `Received a ${count > 1 ? "duplicate" : "new"} pet `,
      thing(itemName(itemId)),
    ],
    wikiPage: itemName(itemId),
  }),
  valuable_drop: ({ data: { value }, itemName }): Story => ({
    label: abbreviated(value),
    sentence: [
      "Received ",
      itemName ? thing(itemName) : "a valuable drop",
      " worth ",
      thing(`${withCommas(value)}\u00a0gp`),
    ],
    wikiPage: itemName,
  }),
});

const CELL = "flex flex-col items-center hover:brightness-125";

/** The ten latest in a row, or all of them in a grid on a narrow screen. */
export const ActivityStrip = Html.component({
  name: "ActivityStrip",
  props: Schema.Struct({
    title: Schema.String,
    activities: Schema.Array(Activity),
    itemSize: Schema.Finite,
    theme: Schema.optional(PanelTheme),
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: { atlas: itemAtlasQuery },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { title, activities, itemSize, theme } = h.props;
    const cells = activities.flatMap((activity, index) => {
      const story = storyOf(activity);
      return story ? [{ id: h.id("cell", `${index}`), activity, story }] : [];
    });
    const panel = Panel(h, { name: title, theme, title: [title] }).class(
      "xl:h-24 xl:w-full",
    );
    if (cells.length === 0) {
      return panel.children(
        h.p
          .class(
            "flex h-full items-center justify-center text-xl text-osrs-gray",
          )
          .children("None tracked yet"),
      );
    }

    return Tips(h, {
      // A tap shows the story, and there is nothing else a click could do.
      props: { closeOnClick: false },
      view: (tips) => {
        const shown = cells.find(({ id }) => id === tips.shownId);
        return panel.children(
          h.ul
            .class(
              "grid h-full grid-cols-3 content-evenly items-center justify-items-center px-1 xl:grid-cols-10 xl:[&>:nth-child(n+11)]:hidden",
            )
            .children(
              cells.map(({ id, activity, story }) => {
                const content = [
                  h.span
                    .class(
                      "flex items-center justify-center drop-shadow-solid-sm",
                    )
                    .children(
                      ActivityPicture(h, {
                        activity,
                        atlas: h.queries.atlas,
                        itemSize,
                        iconSize: 36,
                      }),
                    ),
                  h.span
                    .class("sr-only")
                    .children(
                      story.sentence.map((phrase) => PhraseText(h, phrase)),
                    ),
                  story.label &&
                    h.span
                      .class(
                        "text-osrs-orange",
                        story.isMilestone && "shimmer-text",
                      )
                      .children(story.label),
                ];
                return h.li.key(id).children(
                  story.wikiPage
                    ? tips
                        .trigger(h.a.id(id))
                        .attrs({ href: wikiUrl(story.wikiPage), ...newTab })
                        .class(CELL)
                        .children(content)
                    : tips
                        .trigger(h.button.id(id))
                        .attr("type", "button")
                        .class(CELL, "cursor-default")
                        .children(content),
                );
              }),
            ),
          tips.positioner(h.div).children(
            shown &&
              tips
                .popup(h.div)
                .class("max-w-[300px]")
                .children(
                  h.p
                    .class("text-sm font-semibold")
                    .children(
                      shown.story.sentence.map((phrase) =>
                        PhraseText(h, phrase),
                      ),
                    ),
                  shown.story.note &&
                    h.p
                      .class("mt-1 text-xs text-muted-foreground")
                      .children(shown.story.note),
                  h.p
                    .class("mt-1 text-xs text-muted-foreground")
                    .children(formatRelativeTime(shown.activity.createdAt)),
                ),
          ),
        );
      },
    });
  },
});
