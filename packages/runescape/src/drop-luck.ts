import { getCollectionLogQuantityCap } from "./collection-log-quantity-caps.ts";
import { DROP_RATES } from "./drop-rates.ts";

export type DropSource = {
  name: string;
  /** The drop is a 1 in `oneIn` chance per roll; 1 means always. */
  oneIn: number;
  /** Set when the rate varies within the source (e.g. per wave): the worst rate. */
  oneInMax?: number;
  /** Rolls per kill, when more than one. An average for clue caskets. */
  rolls?: number;
  /** The rate only applies once the kill has given a unique. */
  perUnique?: true;
  /**
   * Hiscore activity that counts this source's kills. Only set when kills times
   * rate gives a fair estimate, so its presence is what enables luck.
   */
  killCount?: string;
};

export type ItemDropRates = {
  sources: DropSource[];
  /** How many further sources exist that aren't listed. */
  more?: number;
};

export type DropLuck =
  | {
      type: "unobtained";
      /** Share of players who would have the item by now. */
      chanceByNow: number;
      /** Some sources' kills are unknown, so the real chance is higher. */
      isMinimum: boolean;
    }
  | {
      type: "obtained";
      expected: number;
      /** Share of players with fewer of the item at these kill counts. */
      luckierThan: number;
      /** Share of players with more of the item at these kill counts. */
      unluckierThan: number;
    };

/** Kill counts by hiscore activity name. Leave out the ones that are unknown. */
export type KillCounts = ReadonlyMap<string, number>;

export function getItemDropRates(itemId: number): ItemDropRates | undefined {
  return DROP_RATES[itemId];
}

/**
 * How lucky a player is with an item, or null when it can't be said fairly.
 *
 * Without the item, every known kill count adds to the chance of having it, so
 * unknown sources only make the result an underestimate. With the item, any
 * unknown source could be where it came from, so all of them must be known.
 */
export function getDropLuck(
  itemId: number,
  quantity: number,
  killCounts: KillCounts,
): DropLuck | null {
  const rates = getItemDropRates(itemId);
  if (!rates) return null;

  const trials: { rolls: number; chance: number }[] = [];
  let isComplete = !rates.more;
  for (const source of rates.sources) {
    const kills = source.killCount
      ? killCounts.get(source.killCount)
      : undefined;
    if (kills === undefined) {
      isComplete = false;
      continue;
    }
    trials.push({
      rolls: Math.round(kills * (source.rolls ?? 1)),
      chance: 1 / source.oneIn,
    });
  }
  if (!trials.some((trial) => trial.rolls > 0)) return null;

  if (quantity === 0) {
    const chanceOfNone = trials.reduce(
      (product, { rolls, chance }) => product * (1 - chance) ** rolls,
      1,
    );
    return {
      type: "unobtained",
      chanceByNow: 1 - chanceOfNone,
      isMinimum: !isComplete,
    };
  }

  // The log stops counting at the cap, so the quantity isn't the number of drops.
  if (!isComplete || quantity >= getCollectionLogQuantityCap(itemId)) {
    return null;
  }

  const distribution = trials
    .map((trial) => binomialUpTo(quantity, trial.rolls, trial.chance))
    .reduce(convolve);
  const luckierThan = distribution
    .slice(0, quantity)
    .reduce((sum, probability) => sum + probability, 0);
  return {
    type: "obtained",
    expected: trials.reduce((sum, t) => sum + t.rolls * t.chance, 0),
    luckierThan: Math.min(1, luckierThan),
    unluckierThan: Math.max(0, 1 - luckierThan - (distribution[quantity] ?? 0)),
  };
}

/** Probabilities of exactly 0..max drops. In logs, as (1-p)^n can underflow. */
function binomialUpTo(max: number, rolls: number, chance: number): number[] {
  const probabilities = new Array<number>(max + 1).fill(0);
  if (chance >= 1) {
    if (rolls <= max) probabilities[rolls] = 1;
    return probabilities;
  }
  let log = rolls * Math.log1p(-chance);
  const logOdds = Math.log(chance) - Math.log1p(-chance);
  for (let k = 0; k <= Math.min(max, rolls); k++) {
    probabilities[k] = Math.exp(log);
    log += Math.log((rolls - k) / (k + 1)) + logOdds;
  }
  return probabilities;
}

function convolve(a: number[], b: number[]): number[] {
  return a.map((_, total) => {
    let sum = 0;
    for (let k = 0; k <= total; k++) {
      sum += (a[k] ?? 0) * (b[total - k] ?? 0);
    }
    return sum;
  });
}
