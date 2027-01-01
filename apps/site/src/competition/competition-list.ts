import type { Html } from "effect/ui/html";

import type { Competition } from "@runeprofile/contract/site/competitions";
import { listClass } from "@runeprofile/ui/box";
import { formatDate } from "@runeprofile/ui/dates";
import { GameIcon } from "@runeprofile/ui/game-icon";

import { CompetitionTimes } from "./competition-times.ts";
import { metricIcon, metricsText, shownMetrics } from "./metrics.ts";

const MOST_ICONS = 6;

/** A row for each, that leads to all of it. */
export const CompetitionList = <M>(
  h: Html.H<M>,
  competitions: ReadonlyArray<Competition>,
  hrefOf: (id: string) => string,
) =>
  h.ul.class(listClass).children(
    competitions.map(({ id, title, metrics, startsAt, endsAt, status }) =>
      h.li
        .key(`${id}`)
        .class(
          "relative flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 hover:bg-muted/60",
        )
        .children(
          h.div.class("flex min-w-0 flex-col gap-y-1").children(
            h.a
              .attrs({
                href: hrefOf(`${id}`),
                // A clan can have the same one each week.
                "aria-label": `${title}, ${formatDate(startsAt)}`,
              })
              // Also for a click next to the title.
              .class(
                "text-title [overflow-wrap:anywhere] after:absolute after:inset-0 hover:underline",
              )
              .children(title),
            CompetitionTimes(h, {
              key: `${id}`,
              props: { startsAt, endsAt, status },
            }),
          ),
          h.div
            .class("flex items-center gap-x-2 text-muted-foreground")
            .children(
              h.span.class("flex shrink-0 gap-x-1").children(
                shownMetrics(metrics)
                  .slice(0, MOST_ICONS)
                  .map((name) =>
                    GameIcon(h, {
                      src: metricIcon(name),
                      alt: "",
                      size: 20,
                    }),
                  ),
              ),
              metricsText(metrics),
            ),
        ),
    ),
  );
