import type { Html } from "effect/ui/html";

import type { PersonalBest } from "@runeprofile/domain/boss-records";
import type { PersonalBestTable } from "@runeprofile/domain/boss-records";

import { TimerIcon } from "../../components/icons.ts";
import { Popup, popupBox } from "../../components/popup.ts";
import { formatPersonalBest } from "../../format/numbers.ts";

export const PersonalBests = <M>(
  h: Html.H<M>,
  personalBests: ReadonlyArray<PersonalBest>,
) =>
  personalBests.map(({ label, seconds }) =>
    h.p
      .key(label)
      .children(
        `${label}: `,
        h.span.class("text-osrs-white").children(formatPersonalBest(seconds)),
      ),
  );

const Table = <M>(h: Html.H<M>, { columns, rows }: PersonalBestTable) =>
  h.table(
    columns.some((column) => column !== "") &&
      h.thead(
        h.tr(
          h.th,
          columns.map((label) =>
            h.th
              .key(label)
              .class("pl-4 text-right font-normal")
              .children(label),
          ),
        ),
      ),
    h.tbody(
      rows.map((row) =>
        h.tr.key(row.label).children(
          h.th
            .class("whitespace-nowrap text-left font-normal")
            .children(row.label),
          row.seconds.map((seconds, index) =>
            h.td
              .key(`${index}`)
              .class(
                "pl-4 text-right",
                seconds === null ? "text-osrs-gray" : "text-osrs-white",
              )
              .children(seconds === null ? "-" : formatPersonalBest(seconds)),
          ),
        ),
      ),
    ),
  );

/** Personal bests the in-game page doesn't show, behind a button. */
export const ExtraPersonalBests = <M>(
  h: Html.H<M>,
  options: {
    readonly page: string;
    readonly personalBests: ReadonlyArray<PersonalBest>;
    readonly table: PersonalBestTable | undefined;
  },
) => {
  const { page, personalBests, table } = options;
  if (personalBests.length === 0 && !table) return undefined;

  return Popup(h, {
    key: page,
    props: { align: "end" },
    view: (popup) =>
      h.div.children(
        popup
          .trigger({ element: h.button })
          .attrs({ type: "button", "aria-label": "PBs: show personal bests" })
          .class(
            "flex h-5 cursor-pointer items-center gap-x-1 bg-white/5 px-1 hover:bg-white/20",
          )
          .children(TimerIcon(h).class("size-4"), "PBs"),
        popup
          .portal(h.div)
          ?.class("popup-layer")
          .children(
            popup.positioner(h.div).children(
              popup
                .popup(h.div)
                .class(
                  popupBox,
                  "w-max p-2 font-runescape text-xl leading-none text-osrs-orange solid-text-shadow",
                )
                .children(
                  PersonalBests(h, personalBests),
                  table && Table(h, table),
                ),
            ),
          ),
      ),
  });
};
