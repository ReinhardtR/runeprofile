import type { Values } from "./game-cache.ts";

export const numberAt = (values: Values, key: number): number | undefined => {
  const value = values.get(key);
  return typeof value === "number" ? value : undefined;
};

export const textAt = (values: Values, key: number): string | undefined => {
  const value = values.get(key);
  return typeof value === "string" ? value : undefined;
};

export const numbersIn = (values: Values): ReadonlyArray<number> =>
  [...values.values()].filter((value) => typeof value === "number");
