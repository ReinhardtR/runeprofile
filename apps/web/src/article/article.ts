import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { listClass } from "@runeprofile/ui/box";
import { linkClass } from "@runeprofile/ui/button";
import { ChevronDownIcon } from "@runeprofile/ui/icons";
import { Note } from "@runeprofile/ui/note";

import { newTab } from "../components/external-links.ts";
import { LightbulbIcon } from "../components/icons.ts";
import { reachable } from "../components/scroll-area.ts";

export const Subheading = <M>(h: Html.H<M>) =>
  h.h3.class("mt-8 mb-2 text-name font-semibold text-mark");

export const Paragraph = <M>(h: Html.H<M>) =>
  h.p.class("leading-7 text-muted-foreground [&:not(:first-child)]:mt-4");

export const Strong = <M>(h: Html.H<M>) =>
  h.b.class("font-semibold text-foreground");

export const Code = <M>(h: Html.H<M>) =>
  h.code.class(
    "rounded-tag bg-muted px-1.5 py-0.5 font-mono text-sm text-foreground",
  );

export const Steps = <M>(h: Html.H<M>) =>
  h.ol.class(
    "mt-4 ml-6 list-decimal space-y-2 leading-7 text-muted-foreground marker:font-semibold marker:text-link",
  );

export const List = <M>(h: Html.H<M>) =>
  h.ul.class(
    "mt-3 ml-6 list-disc space-y-1.5 leading-7 text-muted-foreground marker:text-faint-foreground",
  );

export const TextLink = <M>(h: Html.H<M>, href: string) =>
  h.a
    .attrs(/^[/#]/.test(href) ? { href } : { href, ...newTab })
    .class(linkClass, "underline");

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
        .class("box-content max-w-[calc(100%-2px)] rounded-box border bg-card"),
    );

const CALLOUTS = {
  note: { variant: "info" },
  tip: { variant: "info", icon: LightbulbIcon },
  warning: { variant: "warning" },
} as const;

export const Callout = <M, C extends View.Children<M> | string>(
  h: Html.H<M>,
  options: {
    readonly variant: keyof typeof CALLOUTS;
    readonly title?: string;
    readonly children: C;
  },
) => Note(h, { ...options, ...CALLOUTS[options.variant] }).class("my-6");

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
    .class("mt-4 overflow-x-auto rounded-box border bg-card")
    .children(
      h.table
        .class("w-full text-sm")
        .children(
          h.thead.children(
            h.tr
              .class("border-b")
              .children(
                options.headers.map((header) =>
                  h.th
                    .key(header)
                    .class(
                      "px-4 py-2.5 text-left text-xs font-semibold text-faint-foreground",
                    )
                    .children(header),
                ),
              ),
          ),
          h.tbody
            .class(
              "divide-y divide-line text-muted-foreground [&_td]:px-4 [&_td]:py-2.5",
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
  h.div.class(listClass).children(
    items.map(({ question, answer }) =>
      h.details
        .key(question)
        .class("group px-4")
        .children(
          h.summary
            .class(
              "flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium hover:text-link [&::-webkit-details-marker]:hidden",
            )
            .children(
              question,
              ChevronDownIcon(h).class(
                "size-4 shrink-0 text-faint-foreground transition-transform group-open:rotate-180",
              ),
            ),
          h.div
            .class("pb-4 leading-7 text-muted-foreground")
            .children(answer(h)),
        ),
    ),
  );
