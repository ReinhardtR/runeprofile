/** What `after` has and `before` doesn't, and the other way around. */
export const difference = <A>(
  before: ReadonlyArray<A>,
  after: ReadonlyArray<A>,
) => ({
  added: after.filter((one) => !before.includes(one)),
  removed: before.filter((one) => !after.includes(one)),
});

export const isSameList = <A>(
  a: ReadonlyArray<A>,
  b: ReadonlyArray<A>,
): boolean => a.length === b.length && a.every((one, i) => one === b[i]);
