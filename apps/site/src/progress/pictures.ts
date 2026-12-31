import diariesIcon from "#assets/icons/achievement-diaries.png";
import questsIcon from "#assets/icons/quest.png";
import skillsIcon from "#assets/icons/skills.png";
import questionMarkImage from "#assets/misc/question-mark.png";
import type { Html } from "effect/ui/html";

import {
  caTierIcon,
  hiscoreIcon,
  miscIcon,
  skillIcon,
} from "@runeprofile/ui/sprites";

import type { ItemAtlasResult } from "../api/item-atlas.ts";
import { clogRankAt } from "../collection-log/ranks.ts";
import { ItemIcon } from "../components/item-icon.ts";
import { clogRankIcon, clueScrollIcon } from "../components/sprites.ts";
import type { EventIcon } from "./events.ts";
import { ALL, type Series } from "./series.ts";

/** Always next to its name, so without one of its own. */
export const Picture = <M>(
  h: Html.H<M>,
  options: {
    readonly src: string | undefined;
    readonly size: number;
    readonly class?: string;
  },
) =>
  h.img
    .attrs({ src: options.src ?? questionMarkImage, alt: "" })
    .class("shrink-0 object-contain drop-shadow-solid", options.class)
    .style({ width: `${options.size}px`, height: `${options.size}px` });

export const SmallItem = <M>(
  h: Html.H<M>,
  options: {
    readonly atlas: ItemAtlasResult;
    readonly itemId: number;
    readonly size?: number;
  },
) =>
  ItemIcon(h, {
    atlas: options.atlas,
    id: options.itemId,
    name: "",
    size: options.size ?? 24,
    class: "shrink-0 drop-shadow-solid",
  });

export const KILLS_ICON = miscIcon("combat");
export const XP_ICON = skillsIcon;
export const skillPicture = (name: string) => skillIcon(name.toLowerCase());
export const logPicture = (slots: number) => clogRankIcon(clogRankAt(slots));

/** An item that says something for each part of the log. Clues have their own. */
const SECTION_ITEMS = new Map([
  ["Bosses", 13265], // Abyssal dagger
  ["Raids", 20997], // Twisted bow
  ["Minigames", 10551], // Fighter torso
  ["Other", 13320], // Heron
]);

const pictureOf = ({ id, kind, total }: Series) => {
  switch (kind) {
    case "xp":
      return id === ALL ? XP_ICON : skillPicture(id);
    case "kills":
      return id === ALL ? KILLS_ICON : hiscoreIcon(id);
    case "log":
      return id === ALL ? logPicture(total) : clueScrollIcon("all");
  }
};

export const SeriesIcon = <M>(
  h: Html.H<M>,
  options: {
    readonly series: Series;
    readonly atlas: ItemAtlasResult;
    readonly size?: number;
  },
) => {
  const { series, atlas, size = 24 } = options;
  const itemId =
    series.kind === "log" ? SECTION_ITEMS.get(series.id) : undefined;
  return itemId === undefined
    ? Picture(h, { src: pictureOf(series), size })
    : SmallItem(h, { atlas, itemId, size });
};

export const EventPicture = <M>(
  h: Html.H<M>,
  options: {
    readonly icon: EventIcon;
    readonly atlas: ItemAtlasResult;
    readonly size?: number;
  },
) => {
  const { icon, atlas, size = 24 } = options;
  const picture = (src: string | undefined) => Picture(h, { src, size });
  switch (icon.type) {
    case "item":
      return SmallItem(h, { atlas, itemId: icon.itemId, size });
    case "skill":
      return picture(skillPicture(icon.name));
    case "boss":
      return picture(hiscoreIcon(icon.name));
    case "combat-achievements":
      return picture(caTierIcon(`${icon.tierId}`));
    case "quest":
      return picture(questsIcon);
    case "diary":
      return picture(diariesIcon);
    case "maxed":
      return picture(miscIcon("max_cape"));
  }
};
