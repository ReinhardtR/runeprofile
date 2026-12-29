import React from "react";

import {
  COMBAT_ACHIEVEMENT_BOSSES,
  COMBAT_ACHIEVEMENT_BOSS_HISCORE_ICON_MAP,
} from "@runeprofile/runescape";

import CaMonsterIcons from "~/core/assets/ca-monster-icons.json";
import HiscoreIcons from "~/core/assets/hiscore-icons.json";
import QuestionMarkImage from "~/core/assets/misc/question-mark.png";
import { CombatAchievementProgress } from "~/features/profile/utils/combat-achievements";
import { GameIcon } from "~/shared/components/icons";
import { ProgressBar, ScrollArea } from "~/shared/components/osrs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";

type Boss = { name: string; completed: number; total: number };

/** Every boss with its own tasks; picking one opens its task list. */
export function BossesView({
  progress,
  query,
  onSelect,
}: {
  progress: CombatAchievementProgress;
  query: string;
  onSelect: (bossName: string) => void;
}) {
  const bosses = React.useMemo(() => getBosses(progress), [progress]);
  const allCompleted = progress.completedCount >= progress.tasks.length;
  const visible = bosses.filter((boss) =>
    boss.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <ScrollArea
      className="min-h-0 border-t-2 border-osrs-groove"
      contentClassName="grid grid-cols-2 content-start gap-1 p-1.5 @xl:grid-cols-6"
    >
      {visible.length === 0 && (
        <p className="col-span-full py-8 text-center text-lg text-osrs-gray">
          No bosses found
        </p>
      )}
      {visible.map((boss) => (
        <Tooltip key={boss.name}>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => onSelect(boss.name)}
              className="osrs-plate flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5"
            >
              <BossIcon name={boss.name} />
              <ProgressBar
                value={boss.completed}
                max={boss.total}
                segments={4}
                tone={
                  allCompleted
                    ? "shimmer"
                    : boss.completed === boss.total
                      ? "green"
                      : "yellow"
                }
              />
            </button>
          </TooltipTrigger>
          <TooltipContent>
            <p className="text-sm font-semibold">{boss.name}</p>
            <p className="text-muted-foreground">
              {boss.completed}/{boss.total} tasks
            </p>
          </TooltipContent>
        </Tooltip>
      ))}
    </ScrollArea>
  );
}

function BossIcon({ name }: { name: string }) {
  const hiscoreName = COMBAT_ACHIEVEMENT_BOSS_HISCORE_ICON_MAP[name] ?? name;
  // Some bosses aren't on the hiscores, so they have icons of their own.
  const icon =
    CaMonsterIcons[name as keyof typeof CaMonsterIcons] ??
    HiscoreIcons[hiscoreName as keyof typeof HiscoreIcons];

  return (
    <GameIcon
      src={icon ?? QuestionMarkImage}
      alt={name}
      size={40}
      isBase64={!!icon}
      pixelated={!!icon}
    />
  );
}

function getBosses({ tasks, completed }: CombatAchievementProgress): Boss[] {
  const bosses = new Map<string, Boss>(
    COMBAT_ACHIEVEMENT_BOSSES.map((name) => [
      name,
      { name, completed: 0, total: 0 },
    ]),
  );
  for (const task of tasks) {
    const boss = bosses.get(task.monster);
    if (!boss) continue;
    boss.total += 1;
    if (completed.has(task.index)) boss.completed += 1;
  }
  return [...bosses.values()]
    .filter((boss) => boss.total > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}
