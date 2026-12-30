export const withCommas = (value: number) => value.toLocaleString("en-US");

const UNITS = [
  { size: 1e9, letter: "B" },
  { size: 1e6, letter: "M" },
  { size: 1e3, letter: "K" },
];

/** As in "1.5M". */
export const abbreviated = (value: number) => {
  const unit = UNITS.find(({ size }) => value >= size);
  return unit
    ? `${Number((value / unit.size).toFixed(1))}${unit.letter}`
    : String(value);
};
