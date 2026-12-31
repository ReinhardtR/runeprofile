export const withCommas = (n: number) =>
  n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

const withOneDecimal = (value: number) => `${+value.toFixed(1)}`;

/** Whole numbers, with commas. */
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

const twoDigits = (value: number) => `${value}`.padStart(2, "0");

/** A record time, such as `1:04:09` or `0:48.60`. */
export const formatPersonalBest = (seconds: number) => {
  const totalHundredths = Math.round(seconds * 100);
  const hundredths = totalHundredths % 100;
  const total = Math.floor(totalHundredths / 100);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return [
    hours > 0 ? `${hours}:${twoDigits(minutes)}` : `${minutes}`,
    `:${twoDigits(total % 60)}`,
    hundredths > 0 ? `.${twoDigits(hundredths)}` : "",
  ].join("");
};
