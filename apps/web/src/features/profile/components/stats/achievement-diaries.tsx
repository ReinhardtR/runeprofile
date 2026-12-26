import {
  ACHIEVEMENT_DIARIES,
  ACHIEVEMENT_DIARY_TIER_NAMES,
} from "@runeprofile/runescape";

import { Profile } from "~/core/api";
import {
  ProgressBar,
  ProgressTone,
  ScrollArea,
} from "~/shared/components/osrs";
import { cn } from "~/shared/utils";

export function AchievementDiaries({
  data,
}: {
  data: Profile["achievementDiaryTiers"];
}) {
  const areas = ACHIEVEMENT_DIARIES.map((area) => {
    const tiers = area.tiers.map((total, tierIndex) => ({
      name: ACHIEVEMENT_DIARY_TIER_NAMES[tierIndex],
      total,
      completed:
        data.find((t) => t.areaId === area.id && t.tierIndex === tierIndex)
          ?.completedCount ?? 0,
    }));
    return {
      name: area.name,
      tiers,
      completed: tiers.reduce((sum, tier) => sum + tier.completed, 0),
      total: tiers.reduce((sum, tier) => sum + tier.total, 0),
    };
  });

  return (
    <ScrollArea
      className="h-full border-2 border-osrs-dark-border"
      contentClassName="flex flex-col gap-y-0.5 p-1 text-lg leading-tight"
    >
      {areas.map((area) => (
        <div
          key={area.name}
          className="rounded-xs border-2 border-osrs-dark-border p-0.5"
        >
          <div
            className={cn(
              "flex justify-between",
              area.completed === 0
                ? "text-osrs-red"
                : area.completed === area.total
                  ? "text-osrs-green"
                  : "text-osrs-yellow",
            )}
          >
            <span>{area.name}</span>
            <span className="text-base">
              {area.completed}/{area.total}
            </span>
          </div>
          <div className="grid grid-cols-4 [&>:not(:last-child)>*]:border-r-0">
            {area.tiers.map((tier) => (
              <div
                key={tier.name}
                title={`${tier.name}: ${tier.completed}/${tier.total}`}
              >
                <ProgressBar
                  value={tier.completed}
                  max={tier.total}
                  tone={getTierTone(tier.completed / tier.total)}
                />
              </div>
            ))}
          </div>
        </div>
      ))}
    </ScrollArea>
  );
}

function getTierTone(progress: number): ProgressTone {
  if (progress >= 1) return "green";
  if (progress > 0.66) return "high";
  if (progress > 0.33) return "medium";
  return "low";
}
