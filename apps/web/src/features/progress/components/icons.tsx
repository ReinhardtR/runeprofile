import AccountTypeIcons from "~/core/assets/account-type-icons.json";
import ClueScrollIcons from "~/core/assets/clue-scroll-icons.json";
import CombatAchievementTierIcons from "~/core/assets/combat-achievement-tier-icons.json";
import HiscoreIcons from "~/core/assets/hiscore-icons.json";
import DiaryIcon from "~/core/assets/icons/achievement-diaries.png";
import QuestIcon from "~/core/assets/icons/quest.png";
import SkillsIcon from "~/core/assets/icons/skills.png";
import MiscIcons from "~/core/assets/misc-icons.json";
import QuestionMarkImage from "~/core/assets/misc/question-mark.png";
import SkillIconsLarge from "~/core/assets/skill-icons-large.json";
import { ALL, EventIcon, Series } from "~/features/progress/progress";
import { ItemIcon } from "~/shared/components/item-icon";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import { base64ImgSrc, cn, getCollectionLogRankIcon } from "~/shared/utils";

type IconProps = { size?: number; className?: string };

/** Always next to its name, so without one of its own. */
export const Picture = ({
  src,
  size = 24,
  className,
}: IconProps & { src: string }) => (
  <img
    src={src}
    alt=""
    className={cn("shrink-0 object-contain drop-shadow-solid-sm", className)}
    style={{ width: size, height: size }}
  />
);

const fromJson = (icons: object, name: string) => {
  const icon = (icons as Record<string, string | undefined>)[name];
  return icon ? base64ImgSrc(icon) : QuestionMarkImage;
};

const skillIcon = (name: string) =>
  fromJson(SkillIconsLarge, name.toLowerCase());
const bossIcon = (name: string) => fromJson(HiscoreIcons, name);

export const KILLS_ICON = base64ImgSrc(MiscIcons.combat);
export const XP_ICON = SkillsIcon;

export const getAccountTypeIcon = (key: string) =>
  key in AccountTypeIcons ? fromJson(AccountTypeIcons, key) : undefined;

/** An item that says something for each part of the log. Clues have their own. */
const SECTION_ITEMS: Record<string, number> = {
  Bosses: 13265, // Abyssal dagger
  Raids: 20997, // Twisted bow
  Minigames: 10551, // Fighter torso
  Other: 13320, // Heron
};

export function SeriesIcon({
  series: { id, kind, total },
  size = 24,
}: IconProps & { series: Series }) {
  if (kind === "log" && id in SECTION_ITEMS) {
    return <SmallItem itemId={SECTION_ITEMS[id]!} size={size} />;
  }
  const getSource = () => {
    if (kind === "xp") return id === ALL ? XP_ICON : skillIcon(id);
    if (kind === "kills") return id === ALL ? KILLS_ICON : bossIcon(id);
    return id === ALL
      ? getCollectionLogRankIcon(total)
      : base64ImgSrc(ClueScrollIcons.all);
  };
  return <Picture src={getSource()} size={size} />;
}

export const SmallItem = ({
  itemId,
  size = 24,
  className,
}: IconProps & { itemId: number }) => (
  <ItemIcon
    id={itemId}
    alt=""
    size={size}
    className={cn("shrink-0 drop-shadow-solid-sm", className)}
  />
);

export function EventPicture({
  icon,
  size = 24,
}: IconProps & { icon: EventIcon }) {
  if (icon.type === "item") {
    return <SmallItem itemId={icon.itemId} size={size} />;
  }
  const getSource = () => {
    switch (icon.type) {
      case "skill":
        return skillIcon(icon.name);
      case "boss":
        return bossIcon(icon.name);
      case "combat-achievements":
        return fromJson(CombatAchievementTierIcons, `${icon.tierId}`);
      case "quest":
        return QuestIcon;
      case "diary":
        return DiaryIcon;
      case "maxed":
        return base64ImgSrc(MiscIcons.max_cape);
    }
  };
  return <Picture src={getSource()} size={size} />;
}

/** The first line stands out from the rest. */
export const Hint = ({
  lines: [title, ...details],
  children,
}: {
  lines: (string | undefined)[];
  children: React.ReactElement;
}) => (
  <Tooltip>
    <TooltipTrigger asChild>{children}</TooltipTrigger>
    <TooltipContent>
      <p className="font-medium">{title}</p>
      {details.filter(Boolean).map((line) => (
        <p key={line} className="text-muted-foreground">
          {line}
        </p>
      ))}
    </TooltipContent>
  </Tooltip>
);
