import { withCommas } from "../format/numbers.ts";

const withOneDecimal = (value: number) => value.toFixed(1).replace(/\.0$/, "");

export const formatNumber = (value: number) => withCommas(Math.round(value));

/** 9,512, 48K or 1.2M */
export const formatAmount = (value: number) => {
  if (value >= 999_950_000) return `${withOneDecimal(value / 1e9)}B`;
  if (value >= 999_500) return `${withOneDecimal(value / 1e6)}M`;
  if (value >= 1e4) return `${Math.round(value / 1e3)}K`;
  return formatNumber(value);
};

/** Small averages would all round to the same number. */
export const formatAverage = (value: number) =>
  value < 10 ? withOneDecimal(value) : formatAmount(value);

/** "3 levels" */
export const plural = (count: number, one: string, many = `${one}s`) =>
  `${formatNumber(count)} ${count === 1 ? one : many}`;
