import * as Tabs from "@radix-ui/react-tabs";

import { CombatAchievementAccount } from "@runeprofile/runescape";

import { Profile } from "~/core/api";
import DiariesIcon from "~/core/assets/icons/achievement-diaries.png";
import CombatAchievementsIcon from "~/core/assets/icons/combat-achievements.png";
import QuestsIcon from "~/core/assets/icons/quest.png";
import SkillsIcon from "~/core/assets/icons/skills.png";
import { AchievementDiaries } from "~/features/profile/components/stats/achievement-diaries";
import { CombatAchievementTiers } from "~/features/profile/components/stats/combat-achievement-tiers";
import { QuestList } from "~/features/profile/components/stats/quest-list";
import { Skills } from "~/features/profile/components/stats/skills";
import { ProfileTab } from "~/features/profile/search";
import { Panel } from "~/shared/components/osrs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";

const TABS: readonly { value: ProfileTab; label: string; icon: string }[] = [
  { value: "skills", label: "Skills", icon: SkillsIcon },
  { value: "quests", label: "Quests", icon: QuestsIcon },
  { value: "diaries", label: "Achievement Diaries", icon: DiariesIcon },
  { value: "cas", label: "Combat Achievements", icon: CombatAchievementsIcon },
];

type StatsPanelProps = {
  profile: Profile;
  activeTab: ProfileTab;
  onTabChange: (tab: ProfileTab) => void;
  caAccount: CombatAchievementAccount;
  selectedCaTierId: number;
  onCaTierChange: (tierId: number) => void;
  className?: string;
};

export function StatsPanel({
  profile,
  activeTab,
  onTabChange,
  caAccount,
  selectedCaTierId,
  onCaTierChange,
  className,
}: StatsPanelProps) {
  return (
    <Tabs.Root
      value={activeTab}
      onValueChange={(tab) => onTabChange(tab as ProfileTab)}
      className={className}
    >
      <Panel>
        <Tabs.List className="absolute inset-x-0 -top-4 z-30 flex justify-center gap-x-4">
          {TABS.map(({ value, label, icon }) => (
            <Tooltip key={value}>
              {/* The span takes the tooltip's data-state, which would otherwise
                  overwrite the one the tab uses to say it is active. */}
              <TooltipTrigger asChild>
                <span>
                  <Tabs.Trigger
                    value={value}
                    aria-label={label}
                    className="flex size-8 cursor-pointer items-center justify-center brightness-50 drop-shadow-solid outline-none hover:brightness-100 focus-visible:brightness-100 data-[state=active]:brightness-100"
                  >
                    <img
                      src={icon}
                      alt=""
                      className={value === "skills" ? "size-7" : undefined}
                    />
                  </Tabs.Trigger>
                </span>
              </TooltipTrigger>
              <TooltipContent>{label}</TooltipContent>
            </Tooltip>
          ))}
        </Tabs.List>
        <Tabs.Content value="skills" className="h-full">
          <Skills data={profile.skills} />
        </Tabs.Content>
        <Tabs.Content value="quests" className="h-full">
          <QuestList data={profile.quests} />
        </Tabs.Content>
        <Tabs.Content value="diaries" className="h-full">
          <AchievementDiaries data={profile.achievementDiaryTiers} />
        </Tabs.Content>
        <Tabs.Content value="cas" className="h-full">
          <CombatAchievementTiers
            data={profile.combatAchievementTiers}
            caAccount={caAccount}
            selectedTierId={selectedCaTierId}
            onTierClick={onCaTierChange}
          />
        </Tabs.Content>
      </Panel>
    </Tabs.Root>
  );
}
