// Ported from RuneLite. Copyright (c) 2018, Adam <Adam@sigterm.info>. See LICENSE.

/** Outside the list is an error, as it is for the game. */
export const at = (list: ArrayLike<number>, index: number): number => {
  const value = list[index];
  if (value === undefined)
    throw new RangeError(`No ${index} in a list of ${list.length}`);
  return value;
};

/** Whole numbers of 32 bits, rounded towards zero. */
export const divide = (value: number, by: number): number => {
  if (by === 0) throw new RangeError(`${value} divided by zero`);
  return ((value | 0) / by) | 0;
};
