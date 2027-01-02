import type { Html } from "effect/ui/html";

import type { Profile } from "@runeprofile/contract/site/profiles";
import {
  ACHIEVEMENT_DIARIES,
  ACHIEVEMENT_DIARY_TIER_NAMES,
} from "@runeprofile/runescape";

import {
  ProgressBar,
  type ProgressTone,
} from "../../components/progress-bar.ts";
import { ScrollArea } from "../../components/scroll-area.ts";

const sum = (numbers: ReadonlyArray<number>) =>
  numbers.reduce((total, n) => total + n, 0);

const toAreas = (progress: Profile["achievementDiaryTiers"]) =>
  ACHIEVEMENT_DIARIES.map((area) => {
    const tiers = area.tiers.map((total, tierIndex) => {
      const tier = progress.find(
        (tier) => tier.areaId === area.id && tier.tierIndex === tierIndex,
      );
      return {
        name: ACHIEVEMENT_DIARY_TIER_NAMES[tierIndex] ?? "",
        completed: tier?.completedCount ?? 0,
        total,
      };
    });
    return {
      name: area.name,
      tiers,
      completed: sum(tiers.map((tier) => tier.completed)),
      total: sum(tiers.map((tier) => tier.total)),
    };
  });

const toneOf = (progress: number): ProgressTone => {
  if (progress >= 1) return "green";
  if (progress > 0.66) return "high";
  if (progress > 0.33) return "medium";
  return "low";
};

const areaColor = (area: { completed: number; total: number }) => {
  if (area.completed === 0) return "text-osrs-red";
  return area.completed === area.total ? "text-osrs-green" : "text-osrs-yellow";
};

export const AchievementDiaries = <M>(
  h: Html.H<M>,
  progress: Profile["achievementDiaryTiers"],
) =>
  ScrollArea(h, {
    label: "Achievement diaries",
    class: "h-full border-2 border-osrs-groove",
    contentClass: "flex flex-col gap-y-0.5 p-1 text-game leading-tight",
    children: toAreas(progress).map((area) =>
      h.div
        .key(area.name)
        .class("rounded-tag border-2 border-osrs-groove p-0.5")
        .children(
          h.div
            .class("flex justify-between", areaColor(area))
            .children(
              h.span(area.name),
              h.span
                .class("text-game-sm")
                .children(`${area.completed}/${area.total}`),
            ),
          h.div
            .class("grid grid-cols-4 [&>:not(:last-child)>*]:border-r-0")
            .children(
              area.tiers.map((tier) =>
                h.div
                  .key(tier.name)
                  .attr(
                    "title",
                    `${tier.name}: ${tier.completed}/${tier.total}`,
                  )
                  .children(
                    ProgressBar(h, {
                      value: tier.completed,
                      max: tier.total,
                      tone: toneOf(tier.completed / tier.total),
                      class: "h-[10px]",
                    }),
                  ),
              ),
            ),
        ),
    ),
  });
