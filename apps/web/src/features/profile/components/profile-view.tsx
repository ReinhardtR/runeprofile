import React from "react";

import {
  Cosmetics,
  SupporterBadge,
  getCombatAchievementTierReached,
  toCombatAchievementAccount,
} from "@runeprofile/runescape";

import { Profile } from "~/core/api";
import CombatAchievementTierIcons from "~/core/assets/combat-achievement-tier-icons.json";
import CombatAchievementsIcon from "~/core/assets/icons/combat-achievements.png";
import {
  RecentActivities,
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
import { PanelCount, PanelThemeProvider } from "~/shared/components/osrs";
import { base64ImgSrc, cn, getCollectionLogRankIcon } from "~/shared/utils";

export function ProfileView({
  profile,
  search,
  updateSearch,
  cosmetics,
  badge,
  className,
}: {
  profile: Profile;
  search: ProfileSearch;
  updateSearch: UpdateProfileSearch;
  cosmetics?: Cosmetics;
  badge?: SupporterBadge;
  className?: string;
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

  const clogRankIcon = getCollectionLogRankIcon(clogProgress.obtained);

  return (
    <PanelThemeProvider value={cosmetics?.panelTheme}>
      <div
        className={cn(
          "flex w-full min-w-0 flex-col items-center justify-center gap-8 py-16 xl:flex-row xl:gap-4",
          className,
        )}
      >
        <div className="flex flex-wrap justify-center gap-4 xl:flex-col">
          <CharacterCard
            profile={profile}
            cosmetics={cosmetics}
            badge={badge}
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

        <div className="flex flex-wrap items-center justify-center gap-6 lg:w-[680px] xl:flex-col xl:flex-nowrap">
          <div className="relative lg:w-full">
            {mainPanel === "cas" ? (
              <CombatAchievementsPanel
                title={
                  <PanelCount
                    icon={base64ImgSrc(
                      CombatAchievementTierIcons[
                        String(
                          caTier || 1,
                        ) as keyof typeof CombatAchievementTierIcons
                      ],
                    )}
                    className={
                      caProgress.completedCount >= caProgress.tasks.length
                        ? "shimmer-text"
                        : getProgressClass({
                            obtained: caProgress.completedCount,
                            total: caProgress.tasks.length,
                          })
                    }
                  >
                    {caProgress.completedCount} / {caProgress.tasks.length}
                  </PanelCount>
                }
                profile={profile}
                progress={caProgress}
                caAccount={caAccount}
                filters={caFilters}
                onFiltersChange={(filters) => updateSearch(toCaSearch(filters))}
              />
            ) : (
              <CollectionLog
                title={
                  <PanelCount
                    icon={clogRankIcon}
                    className={getProgressClass(clogProgress)}
                  >
                    {clogProgress.obtained} / {clogProgress.total}
                  </PanelCount>
                }
                username={profile.username}
                accountTypeId={accountType.id}
                items={profile.items}
                nonHiscoreKillCounts={profile.nonHiscoreKillCounts}
                personalBests={profile.personalBests}
                personalBestTables={profile.personalBestTables}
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
              />
            )}
            <button
              type="button"
              aria-label={
                mainPanel === "cas"
                  ? "View collection log"
                  : "View combat achievements"
              }
              onClick={() =>
                updateSearch({
                  "ca-panel": mainPanel === "cas" ? "clog" : "cas",
                })
              }
              className="absolute -top-[14px] left-4 z-30 flex h-7 cursor-pointer items-center gap-1 px-1.5 font-runescape text-sm text-osrs-orange brightness-75 drop-shadow-solid solid-text-shadow hover:brightness-100 lg:left-auto lg:right-4"
            >
              <span className="hidden lg:inline">
                {mainPanel === "cas" ? "View Clog" : "View CAs"}
              </span>
              <img
                src={
                  mainPanel === "cas" ? clogRankIcon : CombatAchievementsIcon
                }
                alt=""
                className="size-6 object-contain"
              />
            </button>
          </div>
          <RecentCollections events={profile.recentItems} />
          <RecentActivities events={profile.recentActivities} />
        </div>
      </div>
    </PanelThemeProvider>
  );
}
