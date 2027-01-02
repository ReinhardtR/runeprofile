import type { Html } from "effect/ui/html";

import { formatAmount, formatNumber } from "@runeprofile/ui/numbers";

import { formatDay, formatFullDay, isWithin } from "./days.ts";
import {
  Empty,
  EmptyRows,
  FlushSection,
  HIGHLIGHTED,
  Hints,
  LINE,
  LINES,
  LongList,
  ROWS,
  Section,
  SeriesRow,
  TWO_COLUMNS,
  lineParts,
} from "./lists.ts";
import { isInSection } from "./log.ts";
import type { Message } from "./messages.ts";
import { EventPicture, SmallItem } from "./pictures.ts";
import { topOf, totalAt } from "./series.ts";
import { SlotHints } from "./slot-hints.ts";
import { type ViewOptions, nothingIn } from "./xp-view.ts";

type H = Html.H<Message>;

export const KillsView = (h: H, options: ViewOptions) => {
  const { progress, range, selected, atlas } = options;
  const top = topOf(progress.bosses, range);
  const most = top[0]?.gain ?? 0;
  return [
    FlushSection(h, {
      title: "Bosses",
      count: "kills",
      children:
        most > 0
          ? LongList(h, {
              key: "bosses",
              items: top,
              limit: 24,
              phoneLimit: 10,
              ...ROWS,
              render: ({ series, gain }, className) =>
                SeriesRow(h, {
                  series,
                  atlas,
                  detail: `${formatNumber(totalAt(series, range.to))} in total`,
                  value: `+${formatNumber(gain)}`,
                  share: gain / most,
                  selected,
                  class: className,
                }),
            })
          : EmptyRows(h, nothingIn(progress.kills, range, "boss kills")),
    }),
    h.div
      .class(TWO_COLUMNS)
      .children(BestDrops(h, options), NewBossSlots(h, options)),
  ];
};

const BestDrops = (h: H, { progress, range, atlas }: ViewOptions) => {
  const drops = progress.events
    .flatMap((event) =>
      event.value !== undefined && isWithin(event, range)
        ? [{ ...event, value: event.value }]
        : [],
    )
    .sort((a, b) => b.value - a.value);
  return Section(h, {
    title: "Best drops",
    count: drops.length,
    children:
      drops.length > 0
        ? Hints(h, {
            key: "drop",
            linesOf: (id) => {
              const drop = drops.find(({ key }) => key === id);
              return drop
                ? [
                    drop.text,
                    `${formatNumber(drop.value)} gp`,
                    formatFullDay(drop.day),
                  ]
                : [];
            },
            view: (hint) =>
              LongList(h, {
                key: "drops",
                items: drops,
                limit: 6,
                ...LINES,
                render: ({ key, icon, text, value }) =>
                  hint(key)
                    .key(key)
                    .class(LINE)
                    .children(
                      ...lineParts(h, {
                        icon: EventPicture(h, { icon, atlas }),
                        text,
                        detail: formatAmount(value),
                        detailClass: HIGHLIGHTED,
                      }),
                    ),
              }),
          })
        : Empty(h),
  });
};

const NewBossSlots = (h: H, { progress, range, atlas }: ViewOptions) => {
  const slots = progress.log.newSlots.filter(
    (slot) =>
      isWithin(slot, range) &&
      (isInSection(slot, "Bosses") || isInSection(slot, "Raids")),
  );
  return Section(h, {
    title: "New boss slots",
    count: slots.length,
    children:
      slots.length > 0
        ? SlotHints(h, {
            key: "boss-slot",
            slots,
            view: (hint) =>
              LongList(h, {
                key: "boss-slots",
                items: slots,
                limit: 6,
                ...LINES,
                render: ({ itemId, name, page, day }) =>
                  hint(`${itemId}`)
                    .key(`${itemId}`)
                    .class(LINE)
                    .children(
                      ...lineParts(h, {
                        icon: SmallItem(h, { atlas, itemId }),
                        text: [
                          name,
                          h.span
                            .class("ml-2 text-xs text-muted-foreground")
                            .children(page),
                        ],
                        detail: formatDay(day),
                      }),
                    ),
              }),
          })
        : Empty(h),
  });
};
