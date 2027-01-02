/** A log this empty may never have been opened. */
const NEAR_EMPTY_LOG = 10;
/** More at once is the log being opened for the first time. */
const MAX_FIRST_ITEMS = 10;

/**
 * Whether items came in because a player opened their log for the first time.
 * They can have had those for years.
 */
export const isLogOpened = (options: {
  readonly itemsBefore: number;
  readonly newItems: number;
}) =>
  options.itemsBefore < NEAR_EMPTY_LOG && options.newItems > MAX_FIRST_ITEMS;
