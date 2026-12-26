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
      className={cn("@container h-[480px] p-1 text-osrs-orange", className)}
    >
      {isMissingTasks ? (
        <div className="osrs-well flex h-full items-center justify-center p-8">
          <p className="max-w-[320px] text-center leading-5">
            This profile was last updated before individual task tracking was
            added. Update via the RuneLite plugin to view tasks.
          </p>
        </div>
      ) : (
        <div className="flex h-full flex-col gap-y-1">
          <div className="flex gap-x-1">
            <button
              type="button"
              onClick={() =>
                onFiltersChange({ view: isTaskView ? "bosses" : "tasks" })
              }
              className="osrs-button h-7 w-[100px] shrink-0 cursor-pointer hover:text-osrs-white @xl:w-[140px]"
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
                className="osrs-well h-7 min-w-0 flex-1 px-2 text-osrs-white outline-none placeholder:text-osrs-gray focus:shadow-[inset_0_0_0_1px_var(--osrs-orange)]"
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
      tone={next ? "green" : "shimmer"}
      className="h-7 min-w-0 flex-1"
    >
      <span className="truncate px-2 text-osrs-white">
        <span className="hidden @xl:inline">Total </span>Points: {points}
        <span className="hidden @xl:inline">
          {next
            ? ` – Next unlock in ${next.points - points} points`
            : " – All tiers unlocked!"}
        </span>
      </span>
    </ProgressBar>
  );
}
