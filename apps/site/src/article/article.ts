import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { newTab } from "../components/external-links.ts";
import {
  ChevronDownIcon,
  InfoIcon,
  LightbulbIcon,
  WarningIcon,
} from "../components/icons.ts";
import { reachable } from "../components/scroll-area.ts";

export const Subheading = <M>(h: Html.H<M>) =>
  h.h3.class("mb-2 mt-8 text-lg font-semibold text-secondary-foreground");

export const Paragraph = <M>(h: Html.H<M>) =>
  h.p.class("leading-7 text-muted-foreground [&:not(:first-child)]:mt-4");

export const Strong = <M>(h: Html.H<M>) =>
  h.b.class("text-secondary-foreground");

export const Code = <M>(h: Html.H<M>) =>
  h.code.class(
    "rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-secondary-foreground",
  );

export const Steps = <M>(h: Html.H<M>) =>
  h.ol.class(
    "mt-4 ml-6 list-decimal space-y-2 leading-7 text-muted-foreground marker:font-semibold marker:text-primary",
  );

export const List = <M>(h: Html.H<M>) =>
  h.ul.class(
    "mt-3 ml-6 list-disc space-y-1.5 leading-7 text-muted-foreground marker:text-muted-foreground/60",
  );

export const TextLink = <M>(h: Html.H<M>, href: string) =>
  h.a
    .attrs(/^[/#]/.test(href) ? { href } : { href, ...newTab })
    .class(
      "font-medium text-secondary-foreground underline underline-offset-4 transition-colors hover:text-primary",
    );

export const Image = <M>(
  h: Html.H<M>,
  attributes: {
    readonly src: string;
    readonly alt: string;
    readonly width: string;
    readonly height: string;
  },
) =>
  h.figure
    .class("my-6 flex flex-col items-center")
    .children(
      h.img
        .attrs({ ...attributes, loading: "lazy" })
        .class(
          "box-content max-w-[calc(100%-2px)] rounded-lg border border-border bg-card/50 shadow-md",
        ),
    );

const CALLOUTS = {
  note: { icon: InfoIcon, color: "text-primary" },
  tip: { icon: LightbulbIcon, color: "text-primary" },
  warning: { icon: WarningIcon, color: "text-destructive" },
};

export const Callout = <M, C extends View.Children<M> | string>(
  h: Html.H<M>,
  options: {
    readonly variant: keyof typeof CALLOUTS;
    readonly title?: string;
    readonly children: C;
  },
) => {
  const { icon, color } = CALLOUTS[options.variant];
  return h.div
    .class(
      "my-6 flex gap-3 rounded-lg border border-border bg-card px-4 py-3.5",
    )
    .children(
      icon(h).class(
        "size-5 shrink-0",
        options.title ? "mt-0.5" : "mt-1",
        color,
      ),
      h.div
        .class("min-w-0")
        .children(
          options.title &&
            h.p
              .class("font-semibold text-secondary-foreground")
              .children(options.title),
          h.div
            .class("leading-7 text-muted-foreground", options.title && "mt-1")
            .children(options.children),
        ),
    );
};

export const Table = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly headers: ReadonlyArray<string>;
    readonly children: C;
  },
) =>
  h.div
    .attrs(reachable(options.label))
    .class("mt-4 overflow-x-auto rounded-lg border border-border bg-card")
    .children(
      h.table
        .class("w-full text-sm")
        .children(
          h.thead.children(
            h.tr
              .class("border-b border-border bg-muted/40")
              .children(
                options.headers.map((header) =>
                  h.th
                    .key(header)
                    .class(
                      "px-4 py-2.5 text-left font-semibold text-secondary-foreground",
                    )
                    .children(header),
                ),
              ),
          ),
          h.tbody
            .class(
              "divide-y divide-border text-muted-foreground [&_td]:px-4 [&_td]:py-2.5",
            )
            .children(options.children),
        ),
    );

export interface Question {
  readonly question: string;
  readonly answer: <M>(h: Html.H<M>) => View.Input<M>;
}

/** Questions that open to show their answer. */
export const Faq = <M>(h: Html.H<M>, items: ReadonlyArray<Question>) =>
  h.div
    .class(
      "divide-y divide-border overflow-hidden rounded-lg border border-border bg-card",
    )
    .children(
      items.map(({ question, answer }) =>
        h.details
          .key(question)
          .class("group px-4")
          .children(
            h.summary
              .class(
                "flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium text-secondary-foreground transition-colors hover:text-primary [&::-webkit-details-marker]:hidden",
              )
              .children(
                question,
                ChevronDownIcon(h).class(
                  "size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180",
                ),
              ),
            h.div
              .class("pb-4 leading-7 text-muted-foreground")
              .children(answer(h)),
          ),
      ),
    );
