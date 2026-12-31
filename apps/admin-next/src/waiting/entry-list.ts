import type { Html } from "effect/ui/html";

import { TimeAgo } from "@runeprofile/ui/time-ago";

import type { Entry } from "./entries.ts";
import { QUEUES } from "./queues.ts";

/** What waits, like the list of a mailbox. What has the focus is open. */
export const EntryList = <M>(
  h: Html.H<M>,
  options: {
    readonly entries: ReadonlyArray<Entry>;
    readonly open: Entry | undefined;
    readonly onOpen: (id: string, place: number) => M;
    /** Enter goes to what can be done with it. */
    readonly onEnter: () => M;
  },
) =>
  h.ul.attr("aria-label", "What waits").children(
    options.entries.map((entry, place) => {
      const { id, queue, text, time } = entry;
      const { icon, kind } = QUEUES[queue];
      return h.li
        .key(id)
        .attr("data-row", "")
        .children(
          h.button
            .class(
              "grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-line px-5 py-2.5 text-left -outline-offset-2 hover:bg-muted/60 aria-[current=true]:bg-picked aria-[current=true]:shadow-[inset_3px_0_var(--color-mark)]",
            )
            .attrs({
              type: "button",
              "aria-current": id === options.open?.id ? "true" : undefined,
            })
            .on("click", () => options.onOpen(id, place))
            .on("focus", () => options.onOpen(id, place))
            .on(
              "keydown",
              ({ key }) => (key === "Enter" ? options.onEnter() : undefined),
              { preventDefault: true },
            )
            .children(
              icon(h).class("size-4 text-faint-foreground"),
              h.span
                .class("min-w-0")
                .children(
                  h.span.class("block truncate font-semibold").children(text),
                  h.span
                    .class("block text-xs text-muted-foreground")
                    .children(kind),
                ),
              h.span
                .class("text-xs text-faint-foreground")
                .children(TimeAgo(h, time)),
            ),
        );
    }),
  );
