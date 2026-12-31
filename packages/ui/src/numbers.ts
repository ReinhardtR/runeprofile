export const withCommas = (n: number) =>
  n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** 1 item, 2 items. */
export const plural = (count: number, one: string, many = `${one}s`) =>
  `${withCommas(count)} ${count === 1 ? one : many}`;

const UNITS = [
  { size: 1e9, suffix: "B" },
  { size: 1e6, suffix: "M" },
  { size: 1e3, suffix: "K" },
];

/** 1234567 as "1.2M". */
export const abbreviated = (n: number) => {
  const unit = UNITS.find(({ size }) => n >= size);
  return unit ? `${+(n / unit.size).toFixed(1)}${unit.suffix}` : `${n}`;
};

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
