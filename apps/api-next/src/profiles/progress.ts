import { Array, DateTime, Duration, Order } from "effect";

import type {
  LoggedItems,
  Progress,
} from "@runeprofile/contract/site/profiles";
import { dropNameField } from "@runeprofile/domain/activity-names";
import {
  gainsOf,
  storedTotalsOf,
  toDayNumber,
} from "@runeprofile/domain/gains";
import { itemsOf } from "@runeprofile/domain/player-state";

import type { ProgressRow } from "./profiles-sql.ts";

/** A log this empty may never have been opened. */
const NEAR_EMPTY_LOG = 10;
/** More at once is the log being opened for the first time. */
const MAX_FIRST_ITEMS = 10;
/** More than anyone gets between two syncs. */
const MAX_NEW_ITEMS = 40;
/** How long the sync that makes a profile can take. */
const FIRST_SYNC_TIME = Duration.toMillis("5 seconds");

const toTime = (timestamp: string) =>
  DateTime.makeUnsafe(`${timestamp.slice(0, 19).replace(" ", "T")}Z`)
    .epochMilliseconds;

/**
 * The items in a player's log by the day we first saw them. Those that came in
 * together by opening the log, or with the profile itself, can have been there
 * for years.
 */
export const groupLoggedItems = (
  items: ReadonlyArray<{
    readonly id: number;
    readonly quantity: number;
    readonly createdAt: string;
  }>,
  profileCreatedAt: string,
): ReadonlyArray<LoggedItems> => {
  const syncs = Array.sortWith(
    Object.entries(
      Array.groupBy(
        items.filter(({ quantity }) => quantity > 0),
        ({ createdAt }) => createdAt,
      ),
    ),
    ([loggedAt]) => loggedAt,
    Order.String,
  );
  const madeAt = toTime(profileCreatedAt);
  const [, days] = Array.mapAccum(syncs, 0, (logged, [loggedAt, added]) => {
    const isOld =
      toTime(loggedAt) - madeAt < FIRST_SYNC_TIME ||
      added.length >= MAX_NEW_ITEMS ||
      (logged < NEAR_EMPTY_LOG && added.length > MAX_FIRST_ITEMS);
    const itemIds = added.map(({ id }) => id);
    return [
      logged + added.length,
      { day: toDayNumber(loggedAt), isOld, itemIds },
    ];
  });
  return Object.values(
    Array.groupBy(days, ({ day, isOld }) => `day ${day} ${isOld}`),
  ).map(([first, ...rest]) => ({
    ...first,
    itemIds: [first, ...rest].flatMap(({ itemIds }) => itemIds),
  }));
};

export const progressOf = (row: ProgressRow, now: DateTime.Utc): Progress => ({
  username: row.username,
  accountType: row.accountType,
  perks: row.perks,
  updatedAt: row.updatedAt,
  today: toDayNumber(DateTime.formatIso(now)),
  ...gainsOf(row.months, storedTotalsOf(row)),
  collectionLog: groupLoggedItems(itemsOf(row.items), row.createdAt),
  events: row.events.flatMap(({ day, activity }) =>
    activity ? [{ ...activity, day, ...dropNameField(activity) }] : [],
  ),
});
