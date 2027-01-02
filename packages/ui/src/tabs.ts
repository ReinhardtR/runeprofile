import { Effect, Stream } from "effect";
import { Mount } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Tag } from "./tag.ts";

/** Shared with tabs that are buttons. */
export const tabsClass = "-mb-px flex flex-wrap gap-x-4 border-b sm:gap-x-6";
export const tabClass =
  "flex h-control items-center gap-2 border-b-2 border-transparent font-semibold whitespace-nowrap text-muted-foreground -outline-offset-2 hover:text-foreground aria-selected:border-mark aria-selected:text-foreground aria-[current=page]:border-mark aria-[current=page]:text-foreground";
export const tabCountClass = "font-medium text-faint-foreground tabular-nums";

/**
 * The router gives the focus to the page when a link was followed, as most
 * lead to another page. These don't, so the tab gets it back.
 */
const KeepFocus = Mount.make("KeepFocus", {}, (tabs: HTMLElement) =>
  Stream.fromEventListener<FocusEvent>(document.body, "focusin").pipe(
    Stream.runForEach(({ target, relatedTarget }) =>
      Effect.sync(() => {
        if (
          target === document.body &&
          document.activeElement === document.body &&
          relatedTarget instanceof HTMLElement &&
          tabs.contains(relatedTarget)
        ) {
          relatedTarget.focus({ preventScroll: true });
        }
      }),
    ),
    Effect.andThen(Effect.never),
  ),
);

/** Tabs that are in the address, so they are links. */
export const TabLinks = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    /** For a page that wants the focus somewhere else. */
    readonly onFollow?: (click: Html.ClickPayload) => M | undefined;
    readonly tabs: ReadonlyArray<{
      readonly label: string;
      readonly count?: string | undefined;
      /** What there is to do in it. */
      readonly todo?: string | undefined;
      /** What to know about it, such as that it is new. */
      readonly tag?: string | undefined;
      readonly href: string;
      readonly isOpen: boolean;
    }>;
  },
) =>
  h.nav
    .class(tabsClass)
    .attr("aria-label", options.label)
    .onMount(KeepFocus())
    .children(
      options.tabs.map(({ count, href, isOpen, label, tag, todo }) =>
        h.a
          .key(label)
          .class(tabClass)
          .attrs({ href, "aria-current": isOpen ? "page" : undefined })
          .on("click", (click) => options.onFollow?.(click))
          .children(
            // The space is for who hears it.
            `${label} `,
            count !== undefined && h.span.class(tabCountClass).children(count),
            tag !== undefined && Tag(h, tag, "mark"),
            todo !== undefined && Tag(h, todo, "warning"),
          ),
      ),
    );
