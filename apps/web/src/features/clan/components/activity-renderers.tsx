import React from "react";

import {
  ActivityEventType,
  COLLECTION_LOG_ITEMS,
  MAX_SKILL_XP,
  getAchievementDiaryAreaName,
  getAchievementDiaryTierName,
  getCombatAchievementTaskByIndex,
  getCombatAchievementTierName,
  getKcBossName,
} from "@runeprofile/runescape";

import AccountTypeIcons from "~/core/assets/account-type-icons.json";
import ClanRankIcons from "~/core/assets/clan-rank-icons.json";
import CombatAchievementTierIcons from "~/core/assets/combat-achievement-tier-icons.json";
import HiscoreIcons from "~/core/assets/hiscore-icons.json";
import AchievementDiaryIcon from "~/core/assets/icons/achievement-diaries.png";
import QuestIcon from "~/core/assets/icons/quest.png";
import MiscIcons from "~/core/assets/misc-icons.json";
import QuestionMarkImage from "~/core/assets/misc/question-mark.png";
import SkillIconsLarge from "~/core/assets/skill-icons-large.json";
import { ClanActivityEvent } from "~/features/clan";
import { Badge, StyledName } from "~/features/supporter";
import { GameIcon } from "~/shared/components/icons";
import { ItemIcon } from "~/shared/components/item-icon";
import { QuestLink } from "~/shared/components/quest-link";
import { WikiLink } from "~/shared/components/wiki-link";
import {
  cn,
  formatRelativeTime,
  numberWithAbbreviation,
  numberWithDelimiter,
} from "~/shared/utils";

export function ActivityContent(props: {
  children: React.ReactNode;
  createdAt?: string;
}) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center flex-1 gap-x-1">
      <div className="flex flex-wrap items-center font-runescape text-lg gap-x-1">
        {props.children}
      </div>
      {props.createdAt && (
        <span className="text-xs text-muted-foreground lg:ml-auto mt-0.5 lg:mt-0">
          {formatRelativeTime(props.createdAt)}
        </span>
      )}
    </div>
  );
}

export function ActivityIcon(props: { children: React.ReactNode }) {
  return (
    <div className="size-9 flex flex-row items-center justify-center">
      {props.children}
    </div>
  );
}

// Contexts that aren't clan-scoped (e.g. group activity feeds) can opt out
// of clan rank icons; the accounts there aren't shown as clan members.
export interface ActivityRenderOptions {
  showClanRank?: boolean;
}

export function ActivityAccount({
  account,
  showClanRank = true,
}: {
  account: ClanActivityEvent["account"];
  showClanRank?: boolean;
}) {
  const accountTypeIcon =
    AccountTypeIcons[account.accountType.key as keyof typeof AccountTypeIcons];
  // Group members needn't be in a clan (clanIcon is null), and unknown icon
  // ids don't resolve — show no rank icon in both cases.
  const clanRankIcon =
    account.clanIcon != null
      ? ClanRankIcons[String(account.clanIcon) as keyof typeof ClanRankIcons]
      : undefined;

  return (
    <div className="flex flex-row items-center gap-x-1.5">
      {showClanRank && !!clanRankIcon && (
        <GameIcon
          src={clanRankIcon}
          alt="Clan rank"
          size={16}
          className="drop-shadow-solid-sm"
        />
      )}
      {!!accountTypeIcon && (
        <GameIcon
          src={accountTypeIcon}
          alt={account.accountType.name}
          size={16}
          className="drop-shadow-solid text-xs"
        />
      )}
      <span className="font-bold text-lg font-runescape solid-text-shadow">
        <StyledName
          username={account.username}
          effect={account.perks?.nameEffect}
        />
      </span>
      {account.perks && <Badge badge={account.perks.badge} size={14} />}
    </div>
  );
}

export const ActivityRenderMap = {
  [ActivityEventType.NEW_ITEM_OBTAINED]: (
    event: Extract<
      ClanActivityEvent,
      { type: typeof ActivityEventType.NEW_ITEM_OBTAINED }
    >,
    options?: ActivityRenderOptions,
  ) => {
    const itemName = COLLECTION_LOG_ITEMS[event.data.itemId] ?? "Unknown";
    return (
      <>
        <ActivityIcon>
          <ItemIcon
            id={event.data.itemId}
            alt={itemName}
            size={36}
            className="z-10 drop-shadow-2xl mx-auto"
          />
        </ActivityIcon>
        <ActivityContent createdAt={event.createdAt}>
          <ActivityAccount
            account={event.account}
            showClanRank={options?.showClanRank}
          />
          <span>obtained</span>
          <WikiLink name={itemName} />
        </ActivityContent>
      </>
    );
  },
  [ActivityEventType.LEVEL_UP]: (
    event: Extract<
      ClanActivityEvent,
      { type: typeof ActivityEventType.LEVEL_UP }
    >,
    options?: ActivityRenderOptions,
  ) => {
    const skillIcon =
      SkillIconsLarge[
        event.data.name.toLowerCase() as unknown as keyof typeof SkillIconsLarge
      ];
    return (
      <>
        <ActivityIcon>
          <GameIcon
            src={skillIcon}
            alt={event.data.name}
            size={26}
            className="drop-shadow-solid-sm"
          />
        </ActivityIcon>
        <ActivityContent createdAt={event.createdAt}>
          <ActivityAccount
            account={event.account}
            showClanRank={options?.showClanRank}
          />
          <span>reached level</span>
          <span className="text-secondary-foreground">
            {event.data.level} in {event.data.name}
          </span>
        </ActivityContent>
      </>
    );
  },
  [ActivityEventType.XP_MILESTONE]: (
    event: Extract<
      ClanActivityEvent,
      { type: typeof ActivityEventType.XP_MILESTONE }
    >,
    options?: ActivityRenderOptions,
  ) => {
    const skillIcon =
      SkillIconsLarge[
        event.data.name.toLowerCase() as unknown as keyof typeof SkillIconsLarge
      ];
    return (
      <>
        <ActivityIcon>
          <GameIcon
            src={skillIcon}
            alt={event.data.name}
            size={26}
            className="drop-shadow-solid-sm"
          />
        </ActivityIcon>
        <ActivityContent createdAt={event.createdAt}>
          <ActivityAccount
            account={event.account}
            showClanRank={options?.showClanRank}
          />
          <span>reached</span>
          <span
            className={cn("text-secondary-foreground", {
              "shimmer-text": event.data.xp >= MAX_SKILL_XP,
            })}
          >
            {numberWithAbbreviation(event.data.xp)} XP in {event.data.name}
          </span>
        </ActivityContent>
      </>
    );
  },
  [ActivityEventType.KC_MILESTONE]: (
    event: Extract<
      ClanActivityEvent,
      { type: typeof ActivityEventType.KC_MILESTONE }
    >,
    options?: ActivityRenderOptions,
  ) => {
    const { boss, kc } = event.data;
    const bossName = getKcBossName(boss);
    return (
      <>
        <ActivityIcon>
          <GameIcon
            src={HiscoreIcons[boss as keyof typeof HiscoreIcons]}
            alt={bossName}
            size={26}
            className="drop-shadow-solid-sm"
          />
        </ActivityIcon>
        <ActivityContent createdAt={event.createdAt}>
          <ActivityAccount
            account={event.account}
            showClanRank={options?.showClanRank}
          />
          <span>{kc === 1 ? "got their" : "reached"}</span>
          <span className="text-secondary-foreground">
            {kc === 1 ? "first" : numberWithDelimiter(kc)} KC at {bossName}
          </span>
        </ActivityContent>
      </>
    );
  },
  [ActivityEventType.ACHIEVEMENT_DIARY_TIER_COMPLETED]: (
    event: Extract<
      ClanActivityEvent,
      { type: typeof ActivityEventType.ACHIEVEMENT_DIARY_TIER_COMPLETED }
    >,
    options?: ActivityRenderOptions,
  ) => {
    const areaName =
      getAchievementDiaryAreaName(event.data.areaId) ?? "Unknown";
    const tierName = getAchievementDiaryTierName(event.data.tier) ?? "Unknown";
    return (
      <>
        <ActivityIcon>
          <img
            src={AchievementDiaryIcon}
            className="size-7 object-contain drop-shadow-solid-sm"
          />
        </ActivityIcon>
        <ActivityContent createdAt={event.createdAt}>
          <ActivityAccount
            account={event.account}
            showClanRank={options?.showClanRank}
          />
          <span>completed the</span>
          <span className="text-secondary-foreground">
            {tierName} diary in {areaName}
          </span>
        </ActivityContent>
      </>
    );
  },
  [ActivityEventType.COMBAT_ACHIEVEMENT_TIER_REACHED]: (
    event: Extract<
      ClanActivityEvent,
      { type: typeof ActivityEventType.COMBAT_ACHIEVEMENT_TIER_REACHED }
    >,
    options?: ActivityRenderOptions,
  ) => {
    const tierIcon =
      CombatAchievementTierIcons[
        event.data.tierId as unknown as keyof typeof CombatAchievementTierIcons
      ];
    const tierName =
      getCombatAchievementTierName(event.data.tierId) ?? "Unknown";
    return (
      <>
        <ActivityIcon>
          <GameIcon
            src={tierIcon}
            alt={tierName}
            size={28}
            className="drop-shadow-solid-sm"
          />
        </ActivityIcon>
        <ActivityContent createdAt={event.createdAt}>
          <ActivityAccount
            account={event.account}
            showClanRank={options?.showClanRank}
          />
          <span>reached the</span>
          <span
            className={cn(
              "text-secondary-foreground",
              event.data.tierId === 6 && "shimmer-text",
            )}
          >
            {tierName} Combat Achievement Tier
          </span>
        </ActivityContent>
      </>
    );
  },
  [ActivityEventType.COMBAT_ACHIEVEMENT_TASK_COMPLETED]: (
    event: Extract<
      ClanActivityEvent,
      { type: typeof ActivityEventType.COMBAT_ACHIEVEMENT_TASK_COMPLETED }
    >,
  ) => {
    const task = getCombatAchievementTaskByIndex(event.data.taskIndex);
    const tierIcon =
      CombatAchievementTierIcons[
        task?.tierId as unknown as keyof typeof CombatAchievementTierIcons
      ];
    const tierName = task
      ? (getCombatAchievementTierName(task.tierId) ?? "Unknown")
      : "Unknown";
    return (
      <>
        <ActivityIcon>
          {tierIcon ? (
            <GameIcon
              src={tierIcon}
              alt={tierName}
              size={28}
              className="drop-shadow-solid-sm"
            />
          ) : (
            <img
              src={QuestionMarkImage}
              alt="Combat Achievement"
              className="z-10 drop-shadow-2xl object-contain mx-auto size-[26px]"
            />
          )}
        </ActivityIcon>
        <ActivityContent createdAt={event.createdAt}>
          <ActivityAccount account={event.account} />
          <span>completed</span>
          <span className="text-secondary-foreground">
            {task?.name ?? "Unknown Task"}
          </span>
        </ActivityContent>
      </>
    );
  },
  [ActivityEventType.QUEST_COMPLETED]: (
    event: Extract<
      ClanActivityEvent,
      { type: typeof ActivityEventType.QUEST_COMPLETED }
    >,
    options?: ActivityRenderOptions,
  ) => {
    return (
      <>
        <ActivityIcon>
          <img
            src={QuestIcon}
            alt="Quest"
            className="size-6.5 object-contain drop-shadow-solid-sm"
          />
        </ActivityIcon>
        <ActivityContent createdAt={event.createdAt}>
          <ActivityAccount
            account={event.account}
            showClanRank={options?.showClanRank}
          />
          <span>completed</span>
          <QuestLink questId={event.data.questId} />
        </ActivityContent>
      </>
    );
  },
  [ActivityEventType.MAXED]: (
    event: Extract<ClanActivityEvent, { type: typeof ActivityEventType.MAXED }>,
    options?: ActivityRenderOptions,
  ) => {
    return (
      <>
        <ActivityIcon>
          <GameIcon
            src={MiscIcons["max_cape"]}
            alt="Maxed"
            size={28}
            className="drop-shadow-solid-sm"
          />
        </ActivityIcon>
        <ActivityContent createdAt={event.createdAt}>
          <ActivityAccount
            account={event.account}
            showClanRank={options?.showClanRank}
          />
          <span>has</span>
          <span className="shimmer-text">Maxed</span>
          <span>all skills.</span>
        </ActivityContent>
      </>
    );
  },
  [ActivityEventType.PET_OBTAINED]: (
    event: Extract<
      ClanActivityEvent,
      { type: typeof ActivityEventType.PET_OBTAINED }
    >,
    options?: ActivityRenderOptions,
  ) => {
    const { itemId, count } = event.data;
    const itemName = COLLECTION_LOG_ITEMS[itemId] ?? "Unknown";
    return (
      <>
        <ActivityIcon>
          <ItemIcon
            id={itemId}
            alt={itemName}
            size={36}
            className="z-10 drop-shadow-2xl mx-auto"
          />
        </ActivityIcon>
        <ActivityContent createdAt={event.createdAt}>
          <ActivityAccount
            account={event.account}
            showClanRank={options?.showClanRank}
          />
          <span>
            {count > 1 ? "received a duplicate pet" : "received a new pet"}
          </span>
          <WikiLink name={itemName} />
          {count > 1 && (
            <span className="text-secondary-foreground">(x{count})</span>
          )}
        </ActivityContent>
      </>
    );
  },
  [ActivityEventType.VALUABLE_DROP]: (
    event: Extract<
      ClanActivityEvent,
      { type: typeof ActivityEventType.VALUABLE_DROP }
    >,
    options?: ActivityRenderOptions,
  ) => {
    return (
      <>
        <ActivityIcon>
          <ItemIcon
            id={event.data.itemId}
            alt={event.itemName ?? "Valuable drop"}
            size={36}
            className="z-10 drop-shadow-2xl mx-auto"
          />
        </ActivityIcon>
        <ActivityContent createdAt={event.createdAt}>
          <ActivityAccount
            account={event.account}
            showClanRank={options?.showClanRank}
          />
          <span>received</span>
          {event.itemName ? (
            <WikiLink name={event.itemName} />
          ) : (
            <span>a valuable drop</span>
          )}
          <span>worth</span>
          <span className="text-secondary-foreground">
            {numberWithDelimiter(event.data.value)} gp
          </span>
        </ActivityContent>
      </>
    );
  },
};
