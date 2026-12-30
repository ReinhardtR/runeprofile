import { and, asc, desc, eq, inArray } from "drizzle-orm";

import {
  Database,
  accounts,
  activities,
  lower,
  playerHistory,
} from "@runeprofile/db";
import {
  AccountTypes,
  ActivityEvent,
  ActivityEventType,
} from "@runeprofile/runescape";

import { getDropItemName } from "~/lib/activity-log/drop-item-name";
import { RuneProfileAccountNotFoundError } from "~/lib/errors";
import { getGains, toDayNumber } from "~/lib/history/gains";
import {
  getStoredTotals,
  getToday,
  storedTotalsQuery,
} from "~/lib/history/player-history";
import { itemColumns, listItems } from "~/lib/profiles/player-items";
import { getPerks, supportColumns } from "~/lib/supporters/supporters";

/** New log items have their own list, and tasks are too many to show. */
const EVENT_TYPES = [
  ActivityEventType.LEVEL_UP,
  ActivityEventType.XP_MILESTONE,
  ActivityEventType.MAXED,
  ActivityEventType.QUEST_COMPLETED,
  ActivityEventType.ACHIEVEMENT_DIARY_TIER_COMPLETED,
  ActivityEventType.COMBAT_ACHIEVEMENT_TIER_REACHED,
  ActivityEventType.PET_OBTAINED,
  ActivityEventType.VALUABLE_DROP,
  ActivityEventType.KC_MILESTONE,
];
type EventType = (typeof EVENT_TYPES)[number];

/** Far above what any player has. The oldest go first. */
const MAX_EVENTS = 5000;

/**
 * Everything the progress page shows, over all time. The page picks the period
 * itself, so it never has to ask again.
 */
export async function getProgress(db: Database, username: string) {
  const account = await db.query.accounts.findFirst({
    where: eq(lower(accounts.username), username.toLowerCase()),
    columns: {
      ...storedTotalsQuery.columns,
      id: true,
      username: true,
      accountType: true,
      createdAt: true,
    },
    with: {
      ...storedTotalsQuery.with,
      playerItems: { columns: itemColumns },
      supporter: { columns: supportColumns },
    },
  });
  if (!account) throw RuneProfileAccountNotFoundError;

  const [months, events, items] = await Promise.all([
    db
      .select()
      .from(playerHistory)
      .where(eq(playerHistory.accountId, account.id))
      .orderBy(asc(playerHistory.month)),
    db
      .select({
        type: activities.type,
        data: activities.data,
        createdAt: activities.createdAt,
      })
      .from(activities)
      .where(
        and(
          eq(activities.accountId, account.id),
          inArray(activities.type, EVENT_TYPES),
        ),
      )
      .orderBy(desc(activities.createdAt), desc(activities.id))
      .limit(MAX_EVENTS),
    listItems(db, account.id, account.playerItems),
  ]);

  return {
    username: account.username,
    accountType:
      AccountTypes.find((type) => type.id === account.accountType) ??
      AccountTypes[0],
    perks: getPerks(account.supporter),
    updatedAt: account.updatedAt,

    // Days are numbers, counted from 1970 in UTC.
    today: toDayNumber(getToday()),
    ...getGains(months, getStoredTotals(account)),
    collectionLog: groupLoggedItems(items, account.createdAt),
    events: events.map(({ type, data, createdAt }) => ({
      type,
      data,
      day: toDayNumber(createdAt),
      itemName: getDropItemName({ type, data } as ActivityEvent),
    })) as Array<
      Extract<ActivityEvent, { type: EventType }> & {
        day: number;
        itemName?: string;
      }
    >,
  };
}

/** Same as when a new item is worth an activity: `checkNewItemObtainedEvents`. */
const NEAR_EMPTY_LOG = 10;
const MAX_FIRST_ITEMS = 10;
/** More than anyone gets between two syncs. */
const MAX_NEW_ITEMS = 40;
/** How long the sync that makes a profile can take, in milliseconds. */
const FIRST_SYNC_TIME = 5_000;

const toTime = (timestamp: string) =>
  Date.parse(`${timestamp.slice(0, 19).replace(" ", "T")}Z`);

/**
 * The items in a player's log by the day we first saw them. `isOld` when they
 * came in together by opening the log, or with the profile itself: those can have
 * been there for years.
 */
export function groupLoggedItems(
  items: { id: number; quantity: number; createdAt: string }[],
  profileCreatedAt: string,
) {
  const syncs = new Map<string, number[]>();
  for (const item of items) {
    if (item.quantity <= 0) continue;
    const sync = syncs.get(item.createdAt);
    if (sync) sync.push(item.id);
    else syncs.set(item.createdAt, [item.id]);
  }

  const groups = new Map<
    string,
    { day: number; isOld: boolean; itemIds: number[] }
  >();
  let logged = 0;
  for (const loggedAt of [...syncs.keys()].sort()) {
    const itemIds = syncs.get(loggedAt)!;
    const isOld =
      toTime(loggedAt) - toTime(profileCreatedAt) < FIRST_SYNC_TIME ||
      itemIds.length >= MAX_NEW_ITEMS ||
      (logged < NEAR_EMPTY_LOG && itemIds.length > MAX_FIRST_ITEMS);
    logged += itemIds.length;

    const day = toDayNumber(loggedAt);
    const key = `${day} ${isOld}`;
    const group = groups.get(key);
    if (group) group.itemIds.push(...itemIds);
    else groups.set(key, { day, isOld, itemIds });
  }
  return [...groups.values()];
}
