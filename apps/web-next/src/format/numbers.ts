export const withCommas = (n: number) =>
  n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");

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
