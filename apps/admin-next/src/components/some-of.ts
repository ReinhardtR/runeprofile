const MOST = 3;

/** The first few, and how many more there are. */
export const someOf = (names: ReadonlyArray<string>): string => {
  const more = names.length - MOST;
  const first = names.slice(0, MOST).join(", ");
  return more > 0 ? `${first} and ${more} more` : first;
};
