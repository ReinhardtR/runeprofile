import React from "react";

import {
  getCombatAchievementTierReached,
  toCombatAchievementAccount,
} from "@runeprofile/runescape";

import { Profile } from "~/core/api";
import CombatAchievementTierIcons from "~/core/assets/combat-achievement-tier-icons.json";
import {
  RecentActivities,
  RecentActivityList,
  RecentCollections,
} from "~/features/profile/components/activity-strip";
import { CharacterCard } from "~/features/profile/components/character/character-card";
import { CollectionLog } from "~/features/profile/components/collection-log/collection-log";
import { CombatAchievementsPanel } from "~/features/profile/components/combat-achievements/combat-achievements-panel";
import { StatsPanel } from "~/features/profile/components/stats/stats-panel";
import {
  COLLECTION_LOG_PAGES,
  MainPanel,
  ProfileSearch,
  UpdateProfileSearch,
  getCaFilters,
  toCaSearch,
} from "~/features/profile/search";
import {
  getCollectionLogProgress,
  getProgressClass,
} from "~/features/profile/utils/collection-log";
import { getCombatAchievementProgress } from "~/features/profile/utils/combat-achievements";
import { base64ImgSrc, cn, getCollectionLogRankIcon } from "~/shared/utils";

export function ProfileView({
  profile,
  search,
  updateSearch,
}: {
  profile: Profile;
  search: ProfileSearch;
  updateSearch: UpdateProfileSearch;
}) {
  const activeTab = search.tab ?? "skills";
  // Opening the combat achievements tab brings its task list with it, unless
  // the other panel was picked on purpose.
  const mainPanel: MainPanel =
    search["ca-panel"] ?? (activeTab === "cas" ? "cas" : "clog");
  const caFilters = getCaFilters(search);

  const { accountType, gimGroupSize } = profile;
  const caAccount = React.useMemo(
    () => ({ accountTypeId: accountType.id, gimGroupSize }),
    [accountType.id, gimGroupSize],
  );
  const caProgress = React.useMemo(
    () =>
      getCombatAchievementProgress(profile.combatAchievementVarps, caAccount),
    [profile.combatAchievementVarps, caAccount],
  );
  const clogProgress = React.useMemo(
    () => getCollectionLogProgress(profile.items),
    [profile.items],
  );
  const caTier = getCombatAchievementTierReached(
    profile.totalCombatAchievementPoints ?? 0,
    caAccount,
  );

  return (
    <div className="flex w-full min-w-0 items-center justify-center px-3 py-6 sm:px-4 lg:py-10 2xl:py-6">
      <div className="grid w-full max-w-[680px] grid-cols-1 gap-4 sm:grid-cols-2 lg:max-w-[956px] lg:grid-cols-[260px_minmax(0,1fr)] 2xl:h-[clamp(780px,100vh-48px,1080px)] 2xl:max-w-[1760px] 2xl:grid-cols-[300px_minmax(0,1fr)_340px] 2xl:grid-rows-[minmax(0,1fr)]">
        <div className="contents lg:flex lg:min-h-0 lg:flex-col lg:gap-4">
          <CharacterCard
            profile={profile}
            className="min-h-[350px] lg:flex-1"
          />
          <StatsPanel
            profile={profile}
            activeTab={activeTab}
            onTabChange={(tab) => updateSearch({ tab, "ca-panel": undefined })}
            caAccount={caAccount}
            selectedCaTierId={caFilters.tierId}
            onCaTierChange={(tierId) => updateSearch(toCaSearch({ tierId }))}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-6 sm:col-span-2 lg:col-span-1 2xl:contents">
          <div className="2xl:flex 2xl:min-h-0 2xl:min-w-0 2xl:flex-col">
            <div role="tablist" className="flex">
              <MainPanelTab
                label="Collection Log"
                icon={getCollectionLogRankIcon(clogProgress.obtained)}
                completed={clogProgress.obtained}
                total={clogProgress.total}
                isActive={mainPanel === "clog"}
                onClick={() => updateSearch({ "ca-panel": "clog" })}
              />
              <MainPanelTab
                label="Combat Achievements"
                icon={base64ImgSrc(
                  CombatAchievementTierIcons[
                    String(
                      caTier || 1,
                    ) as keyof typeof CombatAchievementTierIcons
                  ],
                )}
                completed={caProgress.completedCount}
                total={caProgress.tasks.length}
                isActive={mainPanel === "cas"}
                onClick={() => updateSearch({ "ca-panel": "cas" })}
              />
            </div>
            {mainPanel === "cas" ? (
              <CombatAchievementsPanel
                profile={profile}
                progress={caProgress}
                caAccount={caAccount}
                filters={caFilters}
                onFiltersChange={(filters) => updateSearch(toCaSearch(filters))}
                className="2xl:h-auto 2xl:min-h-0 2xl:flex-1"
              />
            ) : (
              <CollectionLog
                username={profile.username}
                accountTypeId={accountType.id}
                items={profile.items}
                page={
                  search.page ??
                  profile.defaultClogPage ??
                  COLLECTION_LOG_PAGES[0]
                }
                onPageChange={(page) => updateSearch({ page })}
                onViewCombatAchievements={(monster) =>
                  updateSearch({
                    "ca-panel": "cas",
                    ...toCaSearch({ view: "tasks", monster, tierId: 0 }),
                  })
                }
                className="2xl:h-auto 2xl:min-h-0 2xl:flex-1"
              />
            )}
          </div>
          {/* Beside the log where there's width for it, otherwise below. */}
          <div className="flex min-h-0 min-w-0 flex-col gap-6 2xl:pt-3">
            <RecentCollections events={profile.recentItems} />
            <RecentActivities
              events={profile.recentActivities}
              className="2xl:hidden"
            />
            <RecentActivityList
              events={profile.recentActivities}
              className="hidden min-h-0 flex-1 2xl:flex"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function MainPanelTab({
  label,
  icon,
  completed,
  total,
  isActive,
  onClick,
}: {
  label: string;
  icon: string;
  completed: number;
  total: number;
  isActive: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={isActive}
      aria-label={`${label}: ${completed} of ${total}`}
      data-state={isActive ? "active" : "inactive"}
      onClick={onClick}
      className="osrs-stone-tab osrs-text flex h-9 min-w-0 flex-1 cursor-pointer items-center justify-center gap-x-2 text-osrs-orange outline-none"
    >
      <img src={icon} alt="" className="size-6 object-contain" />
      <span className="hidden font-bold sm:inline">{label}</span>
      <span
        className={cn(
          "text-osrs-yellow",
          getProgressClass({ obtained: completed, total }),
          completed >= total && "shimmer-text",
        )}
      >
        {completed}/{total}
      </span>
    </button>
  );
}
