import {
  type DropLuck,
  type DropSource,
  type KillCounts,
  getDropLuck,
  getItemDropRates,
} from "@runeprofile/runescape";

import { cn } from "~/shared/utils";

/**
 * Share of players from which luck counts as good (green) or bad (red). It's the
 * chance of having an item after one full drop rate of kills.
 */
const LUCK_THRESHOLD = 0.63;

/** An item's drop rates, plus the player's luck when kill counts are given. */
export function DropRatesInfo({
  itemId,
  quantity,
  killCounts,
}: {
  itemId: number;
  quantity: number;
  killCounts?: KillCounts;
}) {
  const rates = getItemDropRates(itemId);
  if (!rates) return null;
  const luck = killCounts ? getDropLuck(itemId, quantity, killCounts) : null;

  return (
    <div className="mt-2 min-w-[180px] space-y-0.5 text-xs">
      {rates.sources.map((source) => (
        <div
          key={source.name}
          className="flex flex-row items-baseline justify-between gap-x-6"
        >
          <span className="text-muted-foreground">{source.name}</span>
          <span className="text-right">{formatRate(source)}</span>
        </div>
      ))}
      {rates.more && (
        <p className="text-muted-foreground">
          +{rates.more} more {rates.more === 1 ? "source" : "sources"}
        </p>
      )}
      {luck && (
        <div className="mt-2 space-y-0.5">
          <LuckLine luck={luck} />
        </div>
      )}
    </div>
  );
}

function LuckLine({ luck }: { luck: DropLuck }) {
  if (luck.type === "unobtained") {
    const isDry = luck.chanceByNow >= LUCK_THRESHOLD;
    return (
      <p className={cn("font-semibold", isDry && "text-red-400")}>
        {isDry && "Dry: "}
        {luck.isMinimum &&
          luck.chanceByNow >= 0.01 &&
          luck.chanceByNow <= 0.999 &&
          (isDry ? "at least " : "At least ")}
        {formatShare(luck.chanceByNow)} would have it by now
      </p>
    );
  }

  const isLucky = luck.luckierThan >= LUCK_THRESHOLD;
  const isUnlucky = luck.unluckierThan >= LUCK_THRESHOLD;
  return (
    <>
      <div className="flex flex-row justify-between gap-x-6">
        <span className="text-muted-foreground">Expected by now</span>
        <span>
          {luck.expected.toLocaleString("en-US", {
            maximumSignificantDigits: luck.expected < 100 ? 2 : 3,
          })}
        </span>
      </div>
      <p
        className={cn(
          "font-semibold",
          isLucky && "text-green-400",
          isUnlucky && "text-red-400",
        )}
      >
        {isLucky
          ? `Luckier than ${formatShare(luck.luckierThan)} of players`
          : isUnlucky
            ? `Unluckier than ${formatShare(luck.unluckierThan)} of players`
            : "About average luck"}
      </p>
    </>
  );
}

function formatRate({ oneIn, oneInMax, rolls, perUnique }: DropSource) {
  const best = oneIn === 1 ? "always" : `1/${formatOneIn(oneIn)}`;
  if (best === "always" && !oneInMax) return "Always";
  const rate = oneInMax ? `1/${formatOneIn(oneInMax)} to ${best}` : best;
  return `${rate}${rolls ? ` × ${rolls} rolls` : ""}${perUnique ? " of uniques" : ""}`;
}

function formatOneIn(oneIn: number) {
  return oneIn.toLocaleString("en-US", {
    maximumFractionDigits: oneIn < 100 ? 1 : 0,
  });
}

/** Never rounds to 0% or 100%, which would claim certainty. */
function formatShare(share: number) {
  if (share < 0.01) return "<1%";
  if (share > 0.999) return ">99.9%";
  if (share > 0.99) return `${(Math.floor(share * 1000) / 10).toFixed(1)}%`;
  return `${Math.floor(share * 100)}%`;
}
