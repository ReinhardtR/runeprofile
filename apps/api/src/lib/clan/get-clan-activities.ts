import { SQL, and, asc, desc, eq, inArray, sql } from "drizzle-orm";

import {
  Database,
  accounts,
  activities,
  clanActivities,
  supporters,
} from "@runeprofile/db";
import {
  AccountTypes,
  ActivityEvent,
  ActivityEventTypeValue,
} from "@runeprofile/runescape";

import { getDropItemName } from "~/lib/activity-log/drop-item-name";
import { isNotBanned } from "~/lib/bans/bans";
import {
  CursorPaginationParams,
  encodeCursor,
  getCursorPaginationValues,
} from "~/lib/helpers";
import { getNamePerks, supportSelection } from "~/lib/supporters/supporters";

export type ClanActivitiesFilters = CursorPaginationParams & {
  activityTypes?: ActivityEventTypeValue[];
};

export async function getClanActivities(
  db: Database,
  clanName: string,
  filters?: ClanActivitiesFilters,
) {
  const { cursor, direction, limit } = getCursorPaginationValues(filters);

  // Fetch limit + 1 to determine if there are more results
  const fetchLimit = limit + 1;

  const conditions: SQL[] = [
    eq(clanActivities.clanName, clanName.toLowerCase()),
    isNotBanned,
  ];

  if (filters?.activityTypes && filters.activityTypes.length > 0) {
    conditions.push(
      inArray(clanActivities.activityType, filters.activityTypes),
    );
  }

  // Add cursor condition based on direction
  let cursorCondition: SQL | undefined;
  if (cursor && cursor.createdAt && cursor.id) {
    const cursorDate = cursor.createdAt;
    if (direction === "next") {
      // For descending order: fetch items BEFORE cursor (older items)
      cursorCondition = sql`(${clanActivities.createdAt}, ${clanActivities.activityId}) < (${cursorDate}, ${cursor.id})`;
    } else {
      // For prev: fetch items AFTER cursor (newer items)
      cursorCondition = sql`(${clanActivities.createdAt}, ${clanActivities.activityId}) > (${cursorDate}, ${cursor.id})`;
    }
  }

  if (cursorCondition) {
    conditions.push(cursorCondition);
  }

  const whereCondition = and(...conditions);

  // Query with appropriate ordering
  const query = db
    .select({
      activityId: clanActivities.activityId,
      clanActivityCreatedAt: clanActivities.createdAt,
      id: activities.id,
      type: activities.type,
      data: activities.data,
      createdAt: activities.createdAt,
      username: accounts.username,
      accountType: accounts.accountType,
      clanRank: accounts.clanRank,
      clanIcon: accounts.clanIcon,
      support: supportSelection,
    })
    .from(clanActivities)
    .innerJoin(activities, eq(clanActivities.activityId, activities.id))
    .innerJoin(accounts, eq(activities.accountId, accounts.id))
    .leftJoin(supporters, eq(supporters.accountId, accounts.id))
    .where(whereCondition)
    .orderBy(
      direction === "prev"
        ? asc(clanActivities.createdAt)
        : desc(clanActivities.createdAt),
      direction === "prev"
        ? asc(clanActivities.activityId)
        : desc(clanActivities.activityId),
    )
    .limit(fetchLimit);

  let activitiesList = await query;

  // Determine if there are more results in the current query direction
  const hasMoreInDirection = activitiesList.length > limit;
  if (hasMoreInDirection) {
    activitiesList = activitiesList.slice(0, limit);
  }

  // If going backwards, reverse the results to maintain desc order
  if (direction === "prev") {
    activitiesList = activitiesList.reverse();
  }

  // Determine cursors
  const firstItem = activitiesList[0];
  const lastItem = activitiesList[activitiesList.length - 1];

  const hasPrev =
    direction === "next" ? cursor !== undefined : hasMoreInDirection;
  const hasMore =
    direction === "next" ? hasMoreInDirection : cursor !== undefined;

  // Cursors must encode clan_activities.created_at (what the keyset
  // predicate compares against), not activities.created_at — the two
  // timestamps are set independently and can differ.
  const nextCursor =
    hasMore && lastItem
      ? encodeCursor({
          createdAt: lastItem.clanActivityCreatedAt,
          id: lastItem.id,
        })
      : null;

  const prevCursor =
    hasPrev && firstItem
      ? encodeCursor({
          createdAt: firstItem.clanActivityCreatedAt,
          id: firstItem.id,
        })
      : null;

  const formattedActivities = activitiesList.map((activity) => {
    const accountType =
      AccountTypes.find((type) => type.id === activity.accountType) ||
      AccountTypes[0];

    const activityData = {
      type: activity.type,
      data: activity.data,
    } as ActivityEvent;

    return {
      id: activity.id,
      createdAt: activity.createdAt,
      ...activityData,
      itemName: getDropItemName(activityData),
      account: {
        username: activity.username,
        accountType,
        clanRank: activity.clanRank,
        clanIcon: activity.clanIcon,
        perks: getNamePerks(activity.support),
      },
    };
  });

  return {
    activities: formattedActivities,
    nextCursor,
    prevCursor,
    hasMore,
    hasPrev,
  };
}
