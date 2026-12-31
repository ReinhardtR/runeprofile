import type { Html } from "effect/ui/html";

import { SKILLS } from "@runeprofile/runescape/skills";
import { formatAmount, plural } from "@runeprofile/ui/numbers";

import type { ItemAtlasResult } from "../api/item-atlas.ts";
import { type DayRange, formatDay, isWithin } from "./days.ts";
import type { ProgressEvent } from "./events.ts";
import {
  Empty,
  EmptyRows,
  FlushSection,
  LINE,
  LINES,
  Levels,
  LongList,
  ROWS,
  Section,
  SeriesRow,
  TWO_COLUMNS,
  lineParts,
} from "./lists.ts";
import type { Message } from "./messages.ts";
import { EventPicture } from "./pictures.ts";
import { type Progress, nextLevelOf } from "./progress.ts";
import { type Series, isKnown, levelsIn, topOf } from "./series.ts";

type H = Html.H<Message>;

export interface ViewOptions {
  readonly progress: Progress;
  /** The days picked in the graph, or else the whole period. */
  readonly range: DayRange;
  /** The id of what is in the graph. */
  readonly selected: string;
  readonly atlas: ItemAtlasResult;
}

export const nothingIn = (series: Series, range: DayRange, what: string) =>
  isKnown(series, range) ? `No ${what} in these days.` : "Not tracked yet.";

export const XpView = (
  h: H,
  options: ViewOptions & { readonly latest: DayRange },
) => {
  const { progress, range, selected, atlas, latest } = options;
  const top = topOf(progress.skills, range);
  const most = top[0]?.gain ?? 0;
  const idle = SKILLS.length - top.length;
  return [
    FlushSection(h, {
      title: "Skills",
      count: "XP gained",
      children:
        most > 0
          ? h.div.children(
              LongList(h, {
                key: "skills",
                items: top,
                limit: SKILLS.length,
                phoneLimit: 10,
                ...ROWS,
                render: ({ series, gain }, className) =>
                  SeriesRow(h, {
                    series,
                    atlas,
                    detail: Levels(h, levelsIn(series, range)),
                    value: `+${formatAmount(gain)}`,
                    share: gain / most,
                    selected,
                    class: className,
                  }),
              }),
              idle > 0 &&
                h.p
                  .class(
                    "mx-2.5 mb-2 mt-1 text-xs sm:mx-3.5 text-muted-foreground",
                  )
                  .children(`${plural(idle, "skill")} not trained`),
            )
          : EmptyRows(h, nothingIn(progress.xp, range, "XP")),
    }),
    h.div
      .class(TWO_COLUMNS)
      .children(
        Milestones(h, { events: progress.events, range, atlas }),
        NextLevels(h, { progress, latest, atlas }),
      ),
  ];
};

/** Of the levels of a skill only the highest. */
export const milestonesIn = (
  events: ReadonlyArray<ProgressEvent>,
  range: DayRange,
) => {
  const skills = new Set<string>();
  return (
    events
      .filter((event) => event.group === "milestone" && isWithin(event, range))
      // Newest first, so the first level of a skill is its highest.
      .filter(({ about, isLevel }) => {
        if (!about || !isLevel) return true;
        if (skills.has(about.id)) return false;
        skills.add(about.id);
        return true;
      })
      .sort((a, b) => b.weight - a.weight || b.day - a.day)
  );
};

const Milestones = (
  h: H,
  options: {
    readonly events: ReadonlyArray<ProgressEvent>;
    readonly range: DayRange;
    readonly atlas: ItemAtlasResult;
  },
) => {
  const milestones = milestonesIn(options.events, options.range);
  return Section(h, {
    title: "Milestones",
    count: milestones.length,
    children:
      milestones.length > 0
        ? LongList(h, {
            key: "milestones",
            items: milestones,
            limit: 6,
            ...LINES,
            render: ({ key, icon, text, day }) =>
              h.div
                .key(key)
                .class(LINE)
                .children(
                  ...lineParts(h, {
                    icon: EventPicture(h, { icon, atlas: options.atlas }),
                    text,
                    detail: formatDay(day),
                  }),
                ),
          })
        : Empty(h),
  });
};

const NextLevels = (
  h: H,
  options: {
    readonly progress: Progress;
    readonly latest: DayRange;
    readonly atlas: ItemAtlasResult;
  },
) => {
  const { progress, latest, atlas } = options;
  const next = progress.skills
    .flatMap((skill) => {
      const next = nextLevelOf(skill, progress, latest);
      return next ? [{ skill, ...next }] : [];
    })
    .sort(
      (a, b) =>
        // Two infinities would give NaN.
        (a.daysLeft === b.daysLeft ? 0 : a.daysLeft - b.daysLeft) ||
        a.xpLeft - b.xpLeft,
    )
    .slice(0, 6);
  return Section(h, {
    title: "Next levels",
    children:
      next.length > 0
        ? h.div.class(LINES.class).children(
            next.map(({ skill, level, text }) =>
              h.div
                .key(skill.id)
                .class(LINE)
                .children(
                  ...lineParts(h, {
                    icon: EventPicture(h, {
                      icon: { type: "skill", name: skill.id },
                      atlas,
                    }),
                    text: `Level ${level} ${skill.label}`,
                    detail: text,
                  }),
                ),
            ),
          )
        : Empty(h, "Every skill is 99."),
  });
};
