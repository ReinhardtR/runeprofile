import React from "react";

import {
  CombatAchievementAccount,
  getCombatAchievementTierThresholds,
} from "@runeprofile/runescape";

import { Profile } from "~/core/api";
import { BossesView } from "~/features/profile/components/combat-achievements/bosses-view";
import { TasksView } from "~/features/profile/components/combat-achievements/tasks-view";
import { CaFilters } from "~/features/profile/search";
import { CombatAchievementProgress } from "~/features/profile/utils/combat-achievements";
import { Panel, ProgressBar } from "~/shared/components/osrs";
import { cn } from "~/shared/utils";

type CombatAchievementsPanelProps = {
  title?: React.ReactNode;
  profile: Pick<
    Profile,
    | "combatAchievementTiers"
    | "combatAchievementVarps"
    | "totalCombatAchievementPoints"
  >;
  progress: CombatAchievementProgress;
  caAccount: CombatAchievementAccount;
  filters: CaFilters;
  onFiltersChange: (filters: Partial<CaFilters>) => void;
  className?: string;
};

export function CombatAchievementsPanel({
  title,
  profile,
  progress,
  caAccount,
  filters,
  onFiltersChange,
  className,
}: CombatAchievementsPanelProps) {
  const [bossQuery, setBossQuery] = React.useState("");
  const isTaskView = filters.view === "tasks";

  // Tier counts have been synced for longer than individual tasks have, so an
  // old profile can have completions without saying which ones.
  const isMissingTasks =
    !profile.combatAchievementVarps &&
    profile.combatAchievementTiers.some((tier) => tier.completedCount > 0);

  return (
    <Panel
      title={title}
      className={cn(
        "@container text-osrs-orange lg:h-[480px] lg:w-full",
        className,
      )}
    >
      {isMissingTasks ? (
        <div className="flex h-full items-center justify-center bg-black/90 p-8">
          <p className="max-w-[320px] text-center text-[22px] leading-snug">
            This profile was last updated before individual task tracking was
            added. Update via the RuneLite plugin to view tasks.
          </p>
        </div>
      ) : (
        <div className="flex h-full flex-col">
          <div className="m-1.5 flex flex-col gap-1.5 @xl:flex-row">
            <button
              type="button"
              onClick={() =>
                onFiltersChange({ view: isTaskView ? "bosses" : "tasks" })
              }
              className="h-7 shrink-0 cursor-pointer rounded-sm border-2 border-black bg-black/60 text-[17px] leading-none outline-none hover:text-osrs-white focus-visible:text-osrs-white @xl:w-[132px]"
            >
              {isTaskView ? "Boss List" : "Task List"}
            </button>
            {isTaskView ? (
              <PointsBar
                points={profile.totalCombatAchievementPoints ?? 0}
                caAccount={caAccount}
              />
            ) : (
              <input
                type="search"
                value={bossQuery}
                onChange={(event) => setBossQuery(event.target.value)}
                placeholder="Search..."
                aria-label="Search bosses"
                className="h-7 min-w-0 shrink-0 rounded-sm border-2 border-black bg-black/60 px-2 text-[17px] leading-none text-osrs-white outline-none placeholder:text-osrs-gray focus:border-osrs-orange/50 @xl:flex-1"
              />
            )}
          </div>

          {isTaskView ? (
            <TasksView
              progress={progress}
              filters={filters}
              onFiltersChange={onFiltersChange}
            />
          ) : (
            <BossesView
              progress={progress}
              query={bossQuery}
              onSelect={(monster) =>
                onFiltersChange({ monster, view: "tasks" })
              }
            />
          )}
        </div>
      )}
    </Panel>
  );
}

function PointsBar({
  points,
  caAccount,
}: {
  points: number;
  caAccount: CombatAchievementAccount;
}) {
  const thresholds = getCombatAchievementTierThresholds(caAccount);
  const maxPoints = thresholds[thresholds.length - 1]?.points ?? 0;
  const next = thresholds.find((threshold) => threshold.points > points);

  return (
    <ProgressBar
      value={points}
      max={maxPoints}
      tone={next ? "points" : "shimmer"}
      className="h-7 min-w-0 shrink-0 rounded-sm bg-black/60 @xl:flex-1"
    >
      <span className="truncate px-2 text-lg leading-none text-osrs-white">
        Total Points: {points}
        <span className="hidden @xl:inline">
          {next
            ? ` – Next unlock in ${next.points - points} points`
            : " – All tiers unlocked!"}
        </span>
      </span>
    </ProgressBar>
  );
}
