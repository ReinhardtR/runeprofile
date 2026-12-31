import type { Html } from "effect/ui/html";

import { COLLECTION_LOG_ITEMS } from "@runeprofile/runescape/collection-log";

import type { ItemAtlasResult } from "../api/item-atlas.ts";
import { formatNumber } from "../format/numbers.ts";
import { Calendar } from "./calendar.ts";
import { type DayRange, formatDay, formatFullDay, isWithin } from "./days.ts";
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
import {
  type LogPage,
  type NewSlot,
  byRarity,
  isInSection,
  rarityOf,
} from "./log.ts";
import type { Message } from "./messages.ts";
import { SmallItem } from "./pictures.ts";
import { gainIn, totalAt } from "./series.ts";
import { SlotHints, formatOdds } from "./slot-hints.ts";
import type { ViewOptions } from "./xp-view.ts";

type H = Html.H<Message>;

export const LogView = (
  h: H,
  options: ViewOptions & { readonly selection: DayRange | null },
) => {
  const { progress, range, selected, atlas } = options;
  const { log, today } = progress;
  const inRange = log.newSlots.filter((slot) => isWithin(slot, range));
  return [
    Calendar(h, {
      newSlots: log.newSlots.filter((slot) => isInSection(slot, selected)),
      today,
      firstDay: log.all.since ?? today,
      selection: options.selection,
    }),
    h.div
      .class(TWO_COLUMNS)
      .children(Sections(h, options), AlmostFinished(h, log.pages, atlas)),
    NewSlots(
      h,
      inRange.filter((slot) => isInSection(slot, selected)),
      atlas,
    ),
    h.div
      .class(TWO_COLUMNS)
      .children(
        FinishedPages(h, { pages: log.pages, range, atlas }),
        RarestSlots(h, inRange, atlas),
      ),
  ];
};

const Sections = (h: H, options: ViewOptions) => {
  const { progress, range, selected, atlas } = options;
  return FlushSection(h, {
    title: "Sections",
    count: "slots",
    children: h.div.children(
      progress.log.sections.map((series) => {
        const total = totalAt(series, range.to);
        const gain = gainIn(series, range);
        const max = series.max ?? total;
        return SeriesRow(h, {
          series,
          atlas,
          detail:
            gain > 0 &&
            h.span
              .class("text-secondary-foreground")
              .children(`+${formatNumber(gain)}`),
          value: [
            `${total}`,
            h.span
              .class("font-normal text-muted-foreground")
              .children(`/${max}`),
          ],
          share: total / max,
          selected,
        });
      }),
    ),
  });
};

const MAX_MISSING = 5;
const MAX_MISSING_ON_PHONE = 3;
const MAX_PAGES = 25;

const AlmostFinished = (
  h: H,
  pages: ReadonlyArray<LogPage>,
  atlas: ItemAtlasResult,
) => {
  const almost = pages
    .filter(
      ({ missing, total }) => missing.length > 0 && missing.length < total,
    )
    .sort((a, b) => a.missing.length - b.missing.length || b.total - a.total)
    .slice(0, MAX_PAGES);
  const more = (count: number, className: string) =>
    count > 0 && h.span.class(className).children(`+${count}`);

  return FlushSection(h, {
    title: "Almost finished",
    children:
      almost.length === 0
        ? EmptyRows(h, "No pages started yet.")
        : Hints(h, {
            key: "missing",
            linesOf: (id) => {
              const itemId = Number(id.split(" ").at(-1));
              return [
                COLLECTION_LOG_ITEMS[itemId],
                formatOdds(rarityOf(itemId)),
              ];
            },
            view: (hint) =>
              LongList(h, {
                key: "almost-finished",
                items: almost,
                limit: 5,
                buttonClass: ROWS.buttonClass,
                render: ({ name, total, missing }) =>
                  h.div
                    .key(name)
                    .class(
                      "flex min-h-9 items-center gap-x-3 px-3 py-1.5 text-sm",
                    )
                    .children(
                      h.span
                        .class("flex min-w-0 flex-1 items-baseline gap-x-2")
                        .children(
                          h.span.class("truncate").children(name),
                          h.span
                            .class("text-xs text-muted-foreground")
                            .children(`${total - missing.length}/${total}`),
                        ),
                      h.span
                        .class(
                          "flex shrink-0 items-center gap-x-1.5 text-xs text-muted-foreground",
                        )
                        .children(
                          "needs",
                          missing.slice(0, MAX_MISSING).map((itemId, index) =>
                            hint(`${name} ${itemId}`)
                              .key(`${itemId}`)
                              .attr(
                                "aria-label",
                                COLLECTION_LOG_ITEMS[itemId] ?? "Unknown item",
                              )
                              .class(
                                index >= MAX_MISSING_ON_PHONE &&
                                  "max-md:hidden",
                              )
                              .children(SmallItem(h, { atlas, itemId })),
                          ),
                          more(missing.length - MAX_MISSING, "max-md:hidden"),
                          more(
                            missing.length - MAX_MISSING_ON_PHONE,
                            "md:hidden",
                          ),
                        ),
                    ),
              }),
          }),
  });
};

const RARE = 1000;
/** More common than this, the odds say little. */
const WORTH_SHOWING = 100;

const NewSlots = (
  h: H,
  slots: ReadonlyArray<NewSlot>,
  atlas: ItemAtlasResult,
) =>
  Section(h, {
    title: "New slots",
    count: slots.length,
    children:
      slots.length > 0
        ? SlotHints(h, {
            key: "new-slot",
            slots,
            view: (hint) =>
              LongList(h, {
                key: "new-slots",
                items: slots,
                limit: 12,
                phoneLimit: 6,
                class: "grid gap-x-7 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-3",
                buttonClass: LINES.buttonClass,
                render: ({ itemId, name, page, oneIn, day }, className) =>
                  hint(`${itemId}`)
                    .key(`${itemId}`)
                    .class("flex items-center gap-x-2.5", className)
                    .children(
                      SmallItem(h, { atlas, itemId, size: 32 }),
                      h.div
                        .class("min-w-0 flex-1")
                        .children(
                          h.p.class("truncate text-sm").children(name),
                          h.p
                            .class("truncate text-xs text-muted-foreground")
                            .children(
                              page,
                              oneIn !== undefined &&
                                oneIn >= WORTH_SHOWING && [
                                  " · ",
                                  h.span
                                    .class(oneIn >= RARE && "text-osrs-yellow")
                                    .children(formatOdds(oneIn) ?? ""),
                                ],
                            ),
                        ),
                      h.span
                        .class("text-xs text-muted-foreground")
                        .children(formatDay(day)),
                    ),
              }),
          })
        : Empty(h),
  });

const FinishedPages = (
  h: H,
  options: {
    readonly pages: ReadonlyArray<LogPage>;
    readonly range: DayRange;
    readonly atlas: ItemAtlasResult;
  },
) => {
  const { pages, range, atlas } = options;
  const finished = pages
    .flatMap(({ name, itemId, finished }) =>
      finished ? [{ name, itemId, ...finished }] : [],
    )
    .sort((a, b) => b.day - a.day);
  return Section(h, {
    title: "Finished pages",
    count: `${finished.length} of ${pages.length}`,
    children:
      finished.length > 0
        ? LongList(h, {
            key: "finished-pages",
            items: finished,
            limit: 6,
            ...LINES,
            render: ({ name, itemId, day, isOld }) =>
              h.div
                .key(name)
                .class(LINE)
                .children(
                  ...lineParts(h, {
                    icon: SmallItem(h, { atlas, itemId }),
                    text: name,
                    detail: isOld ? "before we tracked" : formatFullDay(day),
                    detailClass:
                      !isOld &&
                      isWithin({ day }, range) &&
                      "text-secondary-foreground",
                  }),
                ),
          })
        : Empty(h, "None yet."),
  });
};

const RarestSlots = (
  h: H,
  slots: ReadonlyArray<NewSlot>,
  atlas: ItemAtlasResult,
) => {
  const rarest = slots
    .filter(({ oneIn }) => oneIn !== undefined)
    .sort(byRarity)
    .slice(0, 6);
  return Section(h, {
    title: "Rarest new slots",
    children:
      rarest.length > 0
        ? SlotHints(h, {
            key: "rare-slot",
            slots: rarest,
            view: (hint) =>
              h.div.class(LINES.class).children(
                rarest.map(({ itemId, name, oneIn }) =>
                  hint(`${itemId}`)
                    .key(`${itemId}`)
                    .class(LINE)
                    .children(
                      ...lineParts(h, {
                        icon: SmallItem(h, { atlas, itemId }),
                        text: name,
                        detail: formatOdds(oneIn),
                        detailClass: HIGHLIGHTED,
                      }),
                    ),
                ),
              ),
          })
        : Empty(h),
  });
};
