import type { Html } from "effect/ui/html";

import type { Profile } from "@runeprofile/contract/site/profiles";
import {
  COMBAT_ACHIEVEMENT_TIERS,
  getCombatAchievementTierTaskCount,
} from "@runeprofile/runescape";

import { GameIcon } from "../../components/game-icon.ts";
import { ProgressBar } from "../../components/progress-bar.ts";
import { caTierIcon } from "../../components/sprites.ts";
import { caAccount } from "../combat-achievements/progress.ts";

const toTiers = (profile: Profile) =>
  COMBAT_ACHIEVEMENT_TIERS.map(({ id, name }) => {
    const tier = profile.combatAchievementTiers.find((tier) => tier.id === id);
    const completed = tier?.completedCount ?? 0;
    const total =
      tier?.tasksCount ??
      getCombatAchievementTierTaskCount(id, caAccount(profile)) ??
      0;
    return {
      id,
      name,
      completed,
      total,
      isDone: total > 0 && completed >= total,
    };
  });

/** The tiers as toggles that filter the task list. Zero selects all of them. */
export const CombatAchievementTiers = <M>(
  h: Html.H<M>,
  options: {
    readonly profile: Profile;
    readonly selectedId: number;
    readonly onSelect: (tierId: number) => M;
  },
) => {
  const tiers = toTiers(options.profile);
  const shimmer = tiers.every((tier) => tier.isDone) && "shimmer-text";

  return h.div.class("grid h-full grid-cols-2 grid-rows-3 gap-1 p-1").children(
    tiers.map(({ id, name, completed, total, isDone }) => {
      const isSelected = options.selectedId === id;
      const started = completed > 0 ? "text-osrs-yellow" : "text-osrs-gray";
      return h.button
        .key(`${id}`)
        .attrs({
          type: "button",
          "aria-pressed": `${isSelected}`,
          "data-selected": `${isSelected}`,
        })
        .on("click", options.onSelect(isSelected ? 0 : id))
        .class(
          "osrs-plate flex min-h-0 cursor-pointer flex-col items-center justify-center",
        )
        .children(
          h.span
            .class("text-lg leading-none text-osrs-orange", shimmer)
            .children(name),
          GameIcon(h, { src: caTierIcon(`${id}`), alt: "", size: 38 }),
          h.span
            .class(
              "text-sm leading-none",
              isDone ? "text-osrs-green" : started,
              shimmer,
            )
            .children(`${completed}/${total}`),
          ProgressBar(h, {
            value: completed,
            max: total,
            segments: 4,
            tone: shimmer ? "shimmer" : isDone ? "green" : "yellow",
            class: "h-[10px]",
          }),
        );
    }),
  );
};
