import { Schema } from "effect";
import { UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Tips } from "@runeprofile/ui/tips";

import type { ItemAtlasResult } from "../api/item-atlas.ts";
import { Message } from "./messages.ts";
import { SeriesIcon } from "./pictures.ts";
import type { Series } from "./series.ts";

type H = Html.H<Message>;

/** Around rows that have their own padding, to click on. */
export const FlushSection = <R = never>(
  h: H,
  options: {
    readonly title: string;
    readonly count?: string;
    readonly children: View.Input<Message, R>;
  },
) =>
  h.section
    .class("min-w-0 rounded-box border bg-card p-1.5")
    .children(
      Title(h, options).class("px-2.5 pb-2 pt-2.5 sm:px-3.5 sm:pt-3.5"),
      options.children,
    );

export const Section = <R = never>(
  h: H,
  options: {
    readonly title: string;
    readonly count?: string | number;
    readonly children: View.Input<Message, R>;
  },
) =>
  h.section
    .class("min-w-0 rounded-box border bg-card p-4 sm:p-5")
    .children(Title(h, options).class("mb-3.5"), options.children);

const Title = (
  h: H,
  options: { readonly title: string; readonly count?: string | number },
) =>
  h.h2
    .class("text-title")
    .children(
      options.title,
      options.count
        ? h.span
            .class("ml-1.5 text-sm font-normal text-muted-foreground")
            .children(`${options.count}`)
        : undefined,
    );

export const Empty = (h: H, text = "Nothing in these days.") =>
  h.p.class("text-sm text-muted-foreground").children(text);

export const EmptyRows = (h: H, text: string) =>
  h.p
    .class("px-2.5 pb-3 text-sm sm:px-3.5 text-muted-foreground")
    .children(text);

export const TWO_COLUMNS = "grid items-start gap-4 md:grid-cols-2";
export const ROWS = {
  /** Fills the first column before the second. */
  class: "md:columns-2 md:gap-x-5",
  buttonClass: "mx-2.5 mb-2 mt-1 sm:mx-3.5",
};
export const LINES = { class: "grid gap-y-2", buttonClass: "mt-3" };

const ExpandableMessage = UiSchema.TaggedEnum({ Toggled: {} });

const Expandable = Html.component({
  name: "Expandable",
  model: Schema.Boolean,
  message: ExpandableMessage,
}).make({
  init: () => false,
  update: ($) => !$.model,
  parts: (p, isOpen) => ({
    isOpen,
    toggle: p.part("button", (button) =>
      button.attr("type", "button").on("click", ExpandableMessage.Toggled()),
    ),
  }),
});

/** The first few of a list, with a button for the rest. */
export const LongList = <T, R = never>(
  h: H,
  options: {
    readonly key: string;
    readonly items: ReadonlyArray<T>;
    readonly limit: number;
    readonly phoneLimit?: number;
    readonly class?: string;
    readonly buttonClass: string;
    /** Put the class on the item: it hides the ones past the limit. */
    readonly render: (
      item: T,
      className: string | undefined,
    ) => View.Content<Message, R>;
  },
) => {
  const { items, limit, phoneLimit = limit, render } = options;
  return Expandable(h, {
    key: options.key,
    view: ({ isOpen, toggle }) => {
      const more = (hidden: number, className: string) =>
        hidden > 0 &&
        toggle(h.button)
          .class(
            "text-xs font-semibold text-muted-foreground hover:text-foreground",
            options.buttonClass,
            className,
          )
          .children(isOpen ? "Show less" : `Show ${hidden} more`);
      const shown = isOpen
        ? items
        : items.slice(0, Math.max(limit, phoneLimit));
      return h.div
        .class("contents")
        .children(
          h.div
            .class(options.class)
            .children(
              shown.map((item, index) =>
                render(
                  item,
                  !isOpen && index >= phoneLimit ? "max-md:hidden" : undefined,
                ),
              ),
            ),
          more(items.length - limit, "max-md:hidden"),
          more(items.length - phoneLimit, "md:hidden"),
        );
    },
  });
};

/** A name with something on the right. */
export const lineParts = <R1 = never, R2 = never>(
  h: H,
  options: {
    readonly icon: View.Input<Message, R1>;
    readonly text: View.Input<Message, R2>;
    readonly detail: string | undefined;
    readonly detailClass?: string | false | undefined;
  },
) =>
  [
    options.icon,
    h.span.class("min-w-0 flex-1 truncate").children(options.text),
    h.span
      .class("shrink-0 text-xs", options.detailClass || "text-muted-foreground")
      .children(options.detail ?? ""),
  ] as const;

export const LINE = "flex min-w-0 items-center gap-x-2.5 text-sm";
export const HIGHLIGHTED = "font-medium text-osrs-yellow";

type HintLines = ReadonlyArray<string | undefined>;

/**
 * Gives what is in it a tip. The first line of one stands out from the rest.
 * Draw what has one on the builder that `hint` gives for its id.
 */
export const Hints = <R = never>(
  h: H,
  options: {
    readonly key: string;
    readonly linesOf: (id: string) => HintLines;
    readonly view: (
      hint: (id: string) => ReturnType<typeof hintTrigger>,
    ) => View.Input<Message, R>;
  },
) => {
  const prefix = h.id(options.key, "");
  return Tips(h, {
    key: options.key,
    props: { closeOnClick: false },
    view: (tips) => {
      const [title, ...details] =
        tips.shownId === null
          ? []
          : options.linesOf(tips.shownId.slice(prefix.length));
      return h.div.class("contents").children(
        options.view((id) => tips.trigger(hintTrigger(h, prefix + id))),
        tips.positioner(h.div).children(
          tips.popup(h.div).children(
            h.p.class("font-medium").children(title ?? ""),
            details.map(
              (line) =>
                line &&
                h.p.key(line).class("text-muted-foreground").children(line),
            ),
          ),
        ),
      );
    },
  });
};

const hintTrigger = (h: H, id: string) =>
  h.button.id(id).attrs({ type: "button", tabindex: "-1" }).class("text-left");

/** One skill, boss or part of the log, which opens its graph. */
export const SeriesRow = (
  h: H,
  options: {
    readonly series: Series;
    readonly atlas: ItemAtlasResult;
    readonly detail: View.Input<Message, never>;
    readonly value: View.Input<Message, never>;
    /** How much of the bar is filled, up to 1. */
    readonly share: number;
    readonly selected: string;
    readonly class?: string | undefined;
  },
) => {
  const { series, atlas, share } = options;
  return h.button
    .key(series.id)
    .attrs({
      type: "button",
      "aria-pressed": `${series.id === options.selected}`,
    })
    .on("click", Message.PickedSeries({ id: series.id }))
    .class(
      "grid w-full break-inside-avoid grid-cols-[24px_minmax(0,1fr)_18%_72px] items-center gap-x-3 rounded-control px-2.5 py-1.5 text-left text-sm -outline-offset-2 hover:bg-muted/50 aria-pressed:bg-picked sm:grid-cols-[24px_minmax(0,1fr)_30%_72px] sm:px-3.5",
      options.class,
    )
    .children(
      SeriesIcon(h, { series, atlas }),
      h.span
        .class("flex min-w-0 items-baseline gap-x-2")
        .children(
          h.span.class("truncate").children(series.label),
          options.detail &&
            h.span
              .class("shrink-0 text-xs text-muted-foreground")
              .children(options.detail),
        ),
      h.span.class("h-1.5 rounded-full bg-muted").children(
        h.span
          .class("block h-full rounded-full bg-link")
          // Never too short to see.
          .style({ width: share > 0 ? `${Math.max(1.5, share * 100)}%` : "0" }),
      ),
      h.span
        .class("text-right font-semibold tabular-nums")
        .children(options.value),
    );
};

export const Levels = (
  h: H,
  { before, after }: { readonly before: number; readonly after: number },
) =>
  before < after
    ? h.span.class("text-mark").children(`${before} → ${after}`)
    : `${after}`;
