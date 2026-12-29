import {
  COMBAT_ACHIEVEMENT_TIERS,
  CombatAchievementAccount,
  getCombatAchievementTierTaskCount,
} from "@runeprofile/runescape";

import { Profile } from "~/core/api";
import CombatAchievementTierIcons from "~/core/assets/combat-achievement-tier-icons.json";
import { GameIcon } from "~/shared/components/icons";
import { ProgressBar } from "~/shared/components/osrs";
import { cn } from "~/shared/utils";

export function CombatAchievementTiers({
  data,
  caAccount,
  selectedTierId,
  onTierClick,
}: {
  data: Profile["combatAchievementTiers"];
  caAccount: CombatAchievementAccount;
  selectedTierId: number;
  onTierClick: (tierId: number) => void;
}) {
  const tiers = COMBAT_ACHIEVEMENT_TIERS.map(({ id, name }) => {
    const tier = data.find((t) => t.id === id);
    return {
      id,
      name,
      total:
        tier?.tasksCount ??
        getCombatAchievementTierTaskCount(id, caAccount) ??
        0,
      completed: tier?.completedCount ?? 0,
    };
  });

  const allCompleted = tiers.every(
    (t) => t.total > 0 && t.completed >= t.total,
  );

  return (
    <div className="grid h-full grid-cols-2 grid-rows-3 gap-1 p-1">
      {tiers.map((tier) => {
        const isSelected = selectedTierId === tier.id;
        const isCompleted = tier.total > 0 && tier.completed >= tier.total;

        return (
          <button
            key={tier.id}
            type="button"
            aria-pressed={isSelected}
            data-selected={isSelected}
            onClick={() => onTierClick(isSelected ? 0 : tier.id)}
            className="osrs-plate flex min-h-0 cursor-pointer flex-col items-center justify-center"
          >
            <span
              className={cn(
                "text-lg leading-none text-osrs-orange",
                allCompleted && "shimmer-text",
              )}
            >
              {tier.name}
            </span>
            <GameIcon
              src={
                CombatAchievementTierIcons[
                  String(tier.id) as keyof typeof CombatAchievementTierIcons
                ]
              }
              alt=""
              size={38}
            />
            <span
              className={cn(
                "text-sm leading-none",
                isCompleted
                  ? "text-osrs-green"
                  : tier.completed > 0
                    ? "text-osrs-yellow"
                    : "text-osrs-gray",
                allCompleted && "shimmer-text",
              )}
            >
              {tier.completed}/{tier.total}
            </span>
            <ProgressBar
              value={tier.completed}
              max={tier.total}
              segments={4}
              tone={allCompleted ? "shimmer" : isCompleted ? "green" : "yellow"}
            />
          </button>
        );
      })}
    </div>
  );
}
