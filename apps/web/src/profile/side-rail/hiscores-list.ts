import totalLevelIcon from "#assets/icons/skills.png";
import questionMarkImage from "#assets/misc/question-mark.png";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import {
  MAX_COMBAT_LEVEL,
  MAX_SKILL_LEVEL,
  MAX_SKILL_XP,
  MAX_TOTAL_LEVEL,
  SKILLS,
  getCombatLevelFromSkills,
} from "@runeprofile/runescape";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { formatAmount, withCommas } from "@runeprofile/ui/numbers";
import { hiscoreIcon, miscIcon } from "@runeprofile/ui/sprites";
import { Tips } from "@runeprofile/ui/tips";

import { clueScrollIcon } from "../../components/sprites.ts";
import type { Hiscores } from "../queries.ts";

/** The hiscores list every boss after this one, and everything else before. */
const FIRST_BOSS = "Abyssal Sire";

interface Row {
  readonly label: string;
  readonly value?: string;
}

interface Tile {
  readonly name: string;
  readonly icon: string;
  readonly iconSize: number;
  readonly class: string;
  readonly value: string;
  readonly valueClass: string;
  /** In the tooltip, with a line under the first one. */
  readonly rows: ReadonlyArray<Row>;
}

const orNone = (value: number, isKnown: boolean) =>
  isKnown ? withCommas(value) : "--";

const skillTile = ({
  name,
  level,
  xp,
  rank,
}: Hiscores["skills"][number]): Tile => ({
  name,
  icon: hiscoreIcon(name) ?? questionMarkImage,
  iconSize: 22,
  class: "justify-between gap-x-1 px-2 py-1",
  value: `${level}`,
  valueClass:
    xp >= MAX_SKILL_XP
      ? "shimmer-text"
      : level === MAX_SKILL_LEVEL
        ? "text-osrs-green"
        : "text-mark",
  rows: [
    { label: name, value: `Lvl ${level}` },
    { label: "Rank", value: orNone(rank, rank >= 0) },
    { label: "XP", value: withCommas(xp) },
  ],
});

const clueTier = /^Clue Scrolls \((.*)\)$/;

const activityIcon = (name: string) => {
  const tier = clueTier.exec(name)?.[1];
  return tier ? clueScrollIcon(tier.toLowerCase()) : hiscoreIcon(name);
};

/** What has no icon isn't worth showing, like points of ended events. */
const activityTiles = (
  activities: Hiscores["activities"],
): ReadonlyArray<Tile> =>
  activities.flatMap(({ name, rank, score }) => {
    const icon = activityIcon(name);
    if (!icon) return [];
    return [
      {
        name,
        icon,
        iconSize: 22,
        class: "justify-between gap-x-1 px-2 py-1",
        value: score > 0 ? formatAmount(score) : "--",
        valueClass: score > 0 ? "text-mark" : "text-muted-foreground",
        rows: [
          { label: name },
          { label: "Rank", value: orNone(rank, rank >= 0) },
          { label: "Score", value: orNone(score, score > 0) },
        ],
      },
    ];
  });

const summaryTiles = ({ skills }: Hiscores): ReadonlyArray<Tile> => {
  const overall = skills.find(({ name }) => name === "Overall");
  const totalLevel = overall?.level ?? 0;
  const combatLevel = getCombatLevelFromSkills(Array.from(skills));
  const look = { iconSize: 20, class: "justify-center gap-x-2 py-1.5" };
  const valueClass = (isMax: boolean) =>
    isMax ? "text-osrs-green" : "text-mark";
  return [
    {
      ...look,
      name: "Combat Level",
      icon: miscIcon("combat") ?? questionMarkImage,
      value: `${combatLevel}`,
      valueClass: valueClass(combatLevel === MAX_COMBAT_LEVEL),
      rows: [{ label: "Combat Level", value: `${combatLevel}` }],
    },
    {
      ...look,
      name: "Total Level",
      icon: totalLevelIcon,
      value: `${totalLevel}`,
      valueClass: valueClass(totalLevel === MAX_TOTAL_LEVEL),
      rows: [
        { label: "Total Level", value: `${totalLevel}` },
        ...(overall
          ? [{ label: "Overall XP", value: withCommas(overall.xp) }]
          : []),
      ],
    },
  ];
};

const sectionsOf = (hiscores: Hiscores) => {
  const { skills, activities } = hiscores;
  const firstBoss = activities.findIndex(({ name }) => name === FIRST_BOSS);
  const split = firstBoss === -1 ? activities.length : firstBoss;
  return {
    skills: SKILLS.flatMap((name) =>
      skills.filter((skill) => skill.name === name).map(skillTile),
    ),
    summary: summaryTiles(hiscores),
    activities: activityTiles(activities.slice(0, split)),
    bosses: activityTiles(activities.slice(split)),
  };
};

const Section = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  label: string,
  children: C,
) =>
  h.section
    .class("flex flex-col gap-y-1.5")
    .children(
      h.h3.class("text-xs font-semibold text-muted-foreground").children(label),
      children,
    );

const TileDetails = <M>(h: Html.H<M>, rows: ReadonlyArray<Row>) =>
  h.div.children(
    rows.map(({ label, value }, index) =>
      h.div
        .key(label)
        .class(
          "flex items-center justify-between text-sm font-semibold",
          index === 0 && rows.length > 1 && "mb-1 border-b pb-1",
        )
        .children(
          h.span.class("text-foreground").children(label),
          h.span.class("text-mark").children(value),
        ),
    ),
  );

/** A player's ranks, laid out like the hiscores panel of RuneLite. */
export const HiscoresList = <M>(h: Html.H<M>, hiscores: Hiscores) => {
  const { skills, summary, activities, bosses } = sectionsOf(hiscores);
  const tiles = [...skills, ...summary, ...activities, ...bosses];
  const triggerId = (name: string) => h.id("hiscore", name);

  return Tips(h, {
    props: { delay: 100, closeOnClick: false },
    view: (tips) => {
      const shown = tiles.find(({ name }) => triggerId(name) === tips.shownId);
      const Grid = (columns: string, tiles: ReadonlyArray<Tile>) =>
        h.div.class("grid gap-1", columns).children(
          tiles.map((tile) =>
            tips
              .trigger(h.button.key(tile.name).id(triggerId(tile.name)))
              .attr("type", "button")
              .class(
                "flex w-full select-none items-center rounded-control border bg-card font-runescape text-game-lg leading-none transition-colors solid-text-shadow hover:border-border-strong",
                tile.class,
              )
              .children(
                GameIcon(h, {
                  src: tile.icon,
                  alt: tile.name,
                  size: tile.iconSize,
                  class: "shrink-0 drop-shadow-solid",
                }),
                h.span.class(tile.valueClass).children(tile.value),
              ),
          ),
        );

      return h.div
        .class("flex flex-col gap-y-3 p-3 sm:p-4")
        .children(
          h.p
            .class("flex h-control-small items-center text-title")
            .children("Hiscores"),
          Section(h, "Skills", [
            Grid("grid-cols-3", skills),
            Grid("grid-cols-2", summary),
          ]),
          activities.length > 0 &&
            Section(h, "Activities", [Grid("grid-cols-3", activities)]),
          bosses.length > 0 &&
            Section(h, "Bosses", [Grid("grid-cols-3", bosses)]),
          tips
            .positioner(h.div)
            .children(
              shown &&
                tips
                  .popup(h.div)
                  .class("w-55")
                  .children(TileDetails(h, shown.rows)),
            ),
        );
    },
  });
};
