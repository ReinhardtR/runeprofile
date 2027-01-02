import { Schema } from "effect";
import { Html } from "effect/ui/html";

import {
  type DropLuck,
  type DropSource,
  getDropLuck,
  getItemDropRates,
} from "@runeprofile/runescape";
import { plural } from "@runeprofile/ui/numbers";

/**
 * The share of players from which luck counts as good or bad. It is the chance
 * of having an item after one full drop rate of kills.
 */
const LUCK_THRESHOLD = 0.63;

const formatOneIn = (oneIn: number) =>
  oneIn.toLocaleString("en-US", {
    maximumFractionDigits: oneIn < 100 ? 1 : 0,
  });

const formatRate = ({ oneIn, oneInMax, rolls, perUnique }: DropSource) => {
  if (oneIn === 1 && !oneInMax) return "Always";
  const best = oneIn === 1 ? "always" : `1/${formatOneIn(oneIn)}`;
  const rate = oneInMax ? `1/${formatOneIn(oneInMax)} to ${best}` : best;
  return `${rate}${rolls ? ` × ${rolls} rolls` : ""}${perUnique ? " of uniques" : ""}`;
};

/** Never rounds to 0% or 100%, which would claim certainty. */
const formatShare = (share: number) => {
  if (share < 0.01) return "<1%";
  if (share > 0.999) return ">99.9%";
  if (share > 0.99) return `${(Math.floor(share * 1000) / 10).toFixed(1)}%`;
  return `${Math.floor(share * 100)}%`;
};

const Unobtained = <M>(
  h: Html.H<M>,
  { chanceByNow, isMinimum }: Extract<DropLuck, { type: "unobtained" }>,
) => {
  const isDry = chanceByNow >= LUCK_THRESHOLD;
  const isExact = !isMinimum || chanceByNow < 0.01 || chanceByNow > 0.999;
  const atLeast = isExact ? "" : isDry ? "at least " : "At least ";
  return h.p
    .class("font-semibold", isDry && "text-danger")
    .children(
      `${isDry ? "Dry: " : ""}${atLeast}${formatShare(chanceByNow)} would have it by now`,
    );
};

const Obtained = <M>(
  h: Html.H<M>,
  {
    expected,
    luckierThan,
    unluckierThan,
  }: Extract<DropLuck, { type: "obtained" }>,
) => {
  const isLucky = luckierThan >= LUCK_THRESHOLD;
  const isUnlucky = unluckierThan >= LUCK_THRESHOLD;
  return h.div.class("space-y-0.5").children(
    h.div.class("flex flex-row justify-between gap-x-6").children(
      h.span.class("text-muted-foreground").children("Expected by now"),
      h.span.class("font-semibold").children(
        expected.toLocaleString("en-US", {
          maximumSignificantDigits: expected < 100 ? 2 : 3,
        }),
      ),
    ),
    h.p
      .class(
        "font-semibold",
        isLucky ? "text-success" : isUnlucky && "text-danger",
      )
      .children(
        isLucky
          ? `Luckier than ${formatShare(luckierThan)} of players`
          : isUnlucky
            ? `Unluckier than ${formatShare(unluckierThan)} of players`
            : "About average luck",
      ),
  );
};

/** An item's drop rates, plus the player's luck when kill counts are given. */
export const DropRates = Html.component({
  name: "DropRates",
  props: Schema.Struct({
    itemId: Schema.Finite,
    quantity: Schema.Finite,
    killCounts: Schema.optional(
      Schema.ReadonlyMap(Schema.String, Schema.Finite),
    ),
  }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { itemId, quantity, killCounts } = h.props;
    const rates = getItemDropRates(itemId);
    if (!rates) return h.div;
    const luck = killCounts && getDropLuck(itemId, quantity, killCounts);

    return h.div.class("mt-2 min-w-[180px] space-y-0.5 text-xs").children(
      rates.sources.map((source) =>
        h.div
          .key(source.name)
          .class("flex flex-row items-baseline justify-between gap-x-6")
          .children(
            h.span.class("text-muted-foreground").children(source.name),
            h.span
              .class("text-right font-semibold")
              .children(formatRate(source)),
          ),
      ),
      rates.more !== undefined &&
        h.p
          .class("text-muted-foreground")
          .children(`+${plural(rates.more, "more source")}`),
      luck &&
        h.div
          .class("mt-2")
          .children(
            luck.type === "unobtained"
              ? Unobtained(h, luck)
              : Obtained(h, luck),
          ),
    );
  },
});
