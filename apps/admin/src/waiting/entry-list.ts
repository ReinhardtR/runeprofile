import type { Html } from "effect/ui/html";

import { Face } from "@runeprofile/ui/face";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { clanImage } from "../clan-pages/sent-page-view.ts";
import { PlayerFace } from "../components/player-face.ts";
import type { Entry } from "./entries.ts";

/** Of who or what it is about. */
const EntryFace = <M>(h: Html.H<M>, entry: Entry) => {
  if (entry.queue !== "clan-pages") return PlayerFace(h, entry.of, "normal");
  const { clanName, logo } = entry.of;
  return Face(h, {
    username: clanName,
    picture: logo === null ? undefined : clanImage(logo),
  });
};

/** What waits, like the list of a mailbox. What has the focus is open. */
export const EntryList = <M>(
  h: Html.H<M>,
  options: {
    readonly entries: ReadonlyArray<Entry>;
    readonly open: Entry | undefined;
    readonly onOpen: (id: string, place: number, isClick: boolean) => M;
    /** Enter goes to what can be done with it. */
    readonly onEnter: () => M;
  },
) =>
  h.ul.attr("aria-label", "What waits").children(
    options.entries.map((entry, place) => {
      const { fact, id, text, time } = entry;
      return h.li
        .key(id)
        .attr("data-row", "")
        .children(
          h.button
            .class(
              "grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-line px-6 py-3 text-left -outline-offset-2 hover:bg-muted/60 aria-[current=true]:bg-picked aria-[current=true]:shadow-[inset_3px_0_var(--color-mark)]",
            )
            .attrs({
              type: "button",
              "aria-current": id === options.open?.id ? "true" : undefined,
            })
            .on("click", () => options.onOpen(id, place, true))
            .on("focus", () => options.onOpen(id, place, false))
            // Once it is let go: a key that is held would press the next button.
            .on("keyup", ({ key, pressedElsewhere }) =>
              key === "Enter" && !pressedElsewhere
                ? options.onEnter()
                : undefined,
            )
            .children(
              EntryFace(h, entry),
              h.span
                .class("min-w-0")
                .children(
                  h.span
                    .class("block font-semibold break-words")
                    .children(text),
                  " ",
                  h.span
                    .class("block text-xs break-words text-muted-foreground")
                    .children(fact),
                ),
              h.span
                .class("text-xs text-faint-foreground")
                .children(TimeAgo(h, time)),
            ),
        );
    }),
  );
