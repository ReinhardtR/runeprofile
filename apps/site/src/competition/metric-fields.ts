import type { Html } from "effect/ui/html";

import {
  METRIC_NAMES,
  isBossMetric,
} from "@runeprofile/runescape/history-metrics";
import { SKILLS } from "@runeprofile/runescape/skills";
import { buttonClass } from "@runeprofile/ui/button";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { CloseIcon } from "@runeprofile/ui/icons";
import { pickField } from "@runeprofile/ui/pick-field";

import { isOverall, metricIcon } from "./metrics.ts";

/** Down the 3 columns that the game has them in, so that what belongs together is. */
const IN_ORDER = [0, 1, 2].flatMap((column) =>
  SKILLS.filter((_, i) => i % 3 === column),
);

const choiceClass =
  "flex h-control items-center gap-x-2 rounded-control border px-2 text-left font-semibold text-muted-foreground hover:border-border-strong aria-pressed:border-mark aria-pressed:bg-picked aria-pressed:text-foreground";

/** A button per skill, and one for all of them. */
export const SkillFields = <M>(
  h: Html.H<M>,
  options: {
    readonly picked: ReadonlyArray<string>;
    readonly onPick: (picked: ReadonlyArray<string>) => M;
  },
) => {
  const { picked, onPick } = options;
  const isAll = isOverall(picked);
  const Choice = (name: string, isPicked: boolean, next: readonly string[]) =>
    h.button
      .key(name)
      .attrs({ type: "button", "aria-pressed": `${isPicked}` })
      .class(choiceClass)
      .on("click", onPick(next))
      .children(
        GameIcon(h, {
          src: metricIcon(name),
          alt: "",
          size: 20,
          class: "shrink-0",
        }),
        h.span
          .class("truncate")
          .children(
            name,
            name === "Overall" &&
              h.span
                .class("font-normal text-muted-foreground")
                .children(", all skills"),
          ),
      );
  return h.div
    .attrs({ role: "group", "aria-label": "Skills" })
    .class("grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4")
    .children(
      Choice("Overall", isAll, isAll ? [] : SKILLS).class("col-span-full"),
      IN_ORDER.map((name) =>
        Choice(
          name,
          picked.includes(name),
          picked.includes(name)
            ? picked.filter((other) => other !== name)
            : [...picked, name],
        ),
      ),
    );
};

const BossField = pickField({
  name: "BossField",
  items: [...METRIC_NAMES].flatMap(([metric, name]) =>
    isBossMetric(metric) ? [{ value: name, label: name }] : [],
  ),
  iconOf: metricIcon,
});

/** Finds a boss by name, and shows the ones that were picked. */
export const BossFields = <M>(
  h: Html.H<M>,
  options: {
    readonly picked: ReadonlyArray<string>;
    readonly error: string | undefined;
    readonly onPick: (picked: ReadonlyArray<string>) => M;
  },
) => {
  const { picked, error, onPick } = options;
  return h.div.class("flex flex-col gap-3").children(
    BossField(h, {
      // Empty again for the next one.
      key: picked.join(),
      props: { label: "Add a boss", value: "", error },
      onEmit: ({ value }) =>
        value === "" || picked.includes(value)
          ? undefined
          : onPick([...picked, value]),
    }),
    picked.length > 0 &&
      h.ul
        .attr("aria-label", "Bosses")
        .class("flex flex-wrap gap-2")
        .children(
          picked.map((name) =>
            h.li
              .key(name)
              .class(
                "flex items-center gap-x-2 rounded-control bg-picked pl-2.5",
              )
              .children(
                GameIcon(h, { src: metricIcon(name), alt: "", size: 20 }),
                name,
                h.button
                  .attrs({ type: "button", "aria-label": `Remove ${name}` })
                  .class(buttonClass({ variant: "ghost", size: "smallIcon" }))
                  .on("click", onPick(picked.filter((other) => other !== name)))
                  .children(CloseIcon(h).class("size-3.5")),
              ),
          ),
        ),
  );
};
