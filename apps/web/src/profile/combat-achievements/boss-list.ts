import questionMarkImage from "#assets/misc/question-mark.png";
import type { Html } from "effect/ui/html";

import {
  COMBAT_ACHIEVEMENT_BOSSES,
  COMBAT_ACHIEVEMENT_BOSS_HISCORE_ICON_MAP,
} from "@runeprofile/runescape";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { hiscoreIcon } from "@runeprofile/ui/sprites";
import { Tips } from "@runeprofile/ui/tips";

import { ProgressBar } from "../../components/progress-bar.ts";
import { ScrollArea } from "../../components/scroll-area.ts";
import { caMonsterIcon } from "../../components/sprites.ts";
import type { CaProgress } from "./progress.ts";

const bossIcon = (name: string) =>
  caMonsterIcon(name) ??
  hiscoreIcon(COMBAT_ACHIEVEMENT_BOSS_HISCORE_ICON_MAP[name] ?? name) ??
  questionMarkImage;

const bossProgress = ({ tasks, completed }: CaProgress) =>
  COMBAT_ACHIEVEMENT_BOSSES.map((name) => {
    const own = tasks.filter((task) => task.monster === name);
    return {
      name,
      completed: own.filter((task) => completed.has(task.index)).length,
      total: own.length,
    };
  })
    .filter(({ total }) => total > 0)
    .sort((a, b) => a.name.localeCompare(b.name));

/** Every boss with its own tasks. Picking one opens its task list. */
export const BossList = <M>(
  h: Html.H<M>,
  options: {
    readonly progress: CaProgress;
    readonly query: string;
    readonly hidesCompleted: boolean;
    readonly onPick: (bossName: string) => M;
  },
) => {
  const { progress, query, hidesCompleted, onPick } = options;
  const isAllDone = progress.completedCount >= progress.tasks.length;
  const bosses = bossProgress(progress).filter(
    ({ name, completed, total }) =>
      name.toLowerCase().includes(query.trim().toLowerCase()) &&
      !(hidesCompleted && completed === total),
  );

  return Tips(h, {
    key: "bosses",
    props: {},
    view: (tips) => {
      const shown = bosses.find(
        ({ name }) => h.id("boss", name) === tips.shownId,
      );
      return h.div.class("contents").children(
        ScrollArea(h, {
          class: "min-h-0 border-t-2 border-osrs-groove",
          contentClass:
            "grid grid-cols-2 content-start gap-1 p-1.5 @xl:grid-cols-6",
          children:
            bosses.length === 0
              ? [
                  h.p
                    .class(
                      "col-span-full py-8 text-center text-game text-osrs-gray",
                    )
                    .children(
                      hidesCompleted && query.trim() === ""
                        ? "All bosses completed"
                        : "No bosses found",
                    ),
                ]
              : bosses.map(({ name, completed, total }) =>
                  tips
                    .trigger(h.button.key(name).id(h.id("boss", name)))
                    .attr("type", "button")
                    .on("click", onPick(name))
                    .class(
                      "osrs-plate flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5",
                    )
                    .children(
                      GameIcon(h, { src: bossIcon(name), alt: name, size: 40 }),
                      ProgressBar(h, {
                        value: completed,
                        max: total,
                        segments: 4,
                        tone: isAllDone
                          ? "shimmer"
                          : completed === total
                            ? "green"
                            : "yellow",
                        class: "h-[10px]",
                      }),
                    ),
                ),
        }),
        tips
          .positioner(h.div)
          .children(
            shown &&
              tips
                .popup(h.div)
                .children(
                  h.p.class("text-sm font-semibold").children(shown.name),
                  h.p
                    .class("text-muted-foreground")
                    .children(`${shown.completed}/${shown.total} tasks`),
                ),
          ),
      );
    },
  });
};
