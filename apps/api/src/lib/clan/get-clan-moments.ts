import { and, desc, eq, gte, inArray } from "drizzle-orm";

import {
  Database,
  accounts,
  activities,
  clanActivities,
  lower,
  supporters,
} from "@runeprofile/db";
import { AccountTypes } from "@runeprofile/runescape";

import {
  MOMENT_EVENT_TYPES,
  Moment,
  MomentEvent,
  pickMoments,
} from "~/lib/clan/moments";
import { getModelPerks, supportSelection } from "~/lib/supporters/supporters";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const WEEK = 7 * DAY;

/** Moments younger than this are served as they are. */
const FRESH_FOR = 10 * MINUTE;
/** Up to this age they are still served, while newer ones are worked out. */
const SERVE_STALE_FOR = 60 * MINUTE;
/** Reading the whole week again picks up deleted activities. */
const REBUILD_AFTER = DAY;
/** Reads a little further back, for activities saved during the last refresh. */
const OVERLAP = 5 * MINUTE;

type Winner = {
  username: string;
  accountType: (typeof AccountTypes)[number];
  perks: ReturnType<typeof getModelPerks>;
  clan: { rank: number; icon: number; title: string };
};
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never;
export type ClanMoment = DistributiveOmit<Moment, "accountId"> & {
  member: Winner;
};

type CachedMoments = { refreshedAt: number; moments: ClanMoment[] };
/** Holds account ids, so it must never leave the server. */
type CachedWeek = {
  refreshedAt: number;
  rebuiltAt: number;
  events: MomentEvent[];
};

const momentsKey = (clan: string) => `clan-moments:v3:${clan}`;
const weekKey = (clan: string) => `clan-week:v1:${clan}`;

/**
 * This week's standouts in a clan. A week of a busy clan takes seconds to read,
 * so the week is kept in KV and a refresh only reads what is new since.
 */
export async function getClanMoments(params: {
  db: Database;
  kv: KVNamespace;
  clanName: string;
  waitUntil: (promise: Promise<unknown>) => void;
  now?: number;
}): Promise<{ moments: ClanMoment[]; source: "fresh" | "stale" | "miss" }> {
  const { db, kv, waitUntil, now = Date.now() } = params;
  const clan = params.clanName.toLowerCase();

  const cached = await kv.get<CachedMoments>(momentsKey(clan), "json");
  const age = cached ? now - cached.refreshedAt : Infinity;
  if (cached && age < FRESH_FOR)
    return { moments: cached.moments, source: "fresh" };

  const refresh = refreshClanMoments({ db, kv, clan, now });
  if (cached && age < SERVE_STALE_FOR) {
    waitUntil(
      refresh.catch((error) =>
        console.error("Refreshing clan moments failed:", error),
      ),
    );
    return { moments: cached.moments, source: "stale" };
  }
  return { moments: await refresh, source: "miss" };
}

async function refreshClanMoments(params: {
  db: Database;
  kv: KVNamespace;
  clan: string;
  now: number;
}): Promise<ClanMoment[]> {
  const { db, kv, clan, now } = params;

  const cached = await kv.get<CachedWeek>(weekKey(clan), "json");
  const known =
    cached && now - cached.rebuiltAt < REBUILD_AFTER ? cached : null;
  const since = known ? known.refreshedAt - OVERLAP : now - WEEK;

  const [added, members] = await Promise.all([
    getEventsSince(db, clan, since),
    getMembers(db, clan),
  ]);

  const addedIds = new Set(added.map((event) => event.id));
  const events = [
    ...added,
    ...(known?.events.filter((event) => !addedIds.has(event.id)) ?? []),
  ].filter((event) => event.at >= now - WEEK);

  const moments = pickMoments(
    // Someone who has left the clan is no longer its standout.
    events.filter((event) => members.has(event.accountId)),
  ).map(({ accountId, ...moment }): ClanMoment => ({
    ...moment,
    member: members.get(accountId)!,
  }));

  const week: CachedWeek = {
    refreshedAt: now,
    rebuiltAt: known?.rebuiltAt ?? now,
    events,
  };
  const result: CachedMoments = { refreshedAt: now, moments };
  const options = { expirationTtl: DAY / 1000 };
  await Promise.all([
    kv.put(weekKey(clan), JSON.stringify(week), options),
    kv.put(momentsKey(clan), JSON.stringify(result), options),
  ]).catch((error) => console.error("Caching clan moments failed:", error));

  return moments;
}

async function getEventsSince(db: Database, clan: string, since: number) {
  const rows = await db
    .select({
      id: activities.id,
      accountId: activities.accountId,
      createdAt: clanActivities.createdAt,
      type: activities.type,
      data: activities.data,
    })
    .from(clanActivities)
    .innerJoin(activities, eq(clanActivities.activityId, activities.id))
    .where(
      and(
        eq(clanActivities.clanName, clan),
        inArray(clanActivities.activityType, [...MOMENT_EVENT_TYPES]),
        gte(clanActivities.createdAt, new Date(since).toISOString()),
      ),
    )
    // Only on this branch, so the twin sees no luck in the order of a tie.
    .orderBy(desc(clanActivities.createdAt), desc(clanActivities.activityId));

  return rows.map(
    ({ createdAt, ...event }) =>
      ({
        ...event,
        at: Date.parse(`${createdAt.replace(" ", "T")}Z`),
      }) as MomentEvent,
  );
}

async function getMembers(db: Database, clan: string) {
  const rows = await db
    .select({
      id: accounts.id,
      username: accounts.username,
      accountType: accounts.accountType,
      rank: accounts.clanRank,
      icon: accounts.clanIcon,
      title: accounts.clanTitle,
      support: supportSelection,
    })
    .from(accounts)
    .leftJoin(supporters, eq(supporters.accountId, accounts.id))
    .where(eq(lower(accounts.clanName), clan));

  return new Map(
    rows.map((row): [string, Winner] => [
      row.id,
      {
        username: row.username,
        accountType:
          AccountTypes.find((type) => type.id === row.accountType) ??
          AccountTypes[0],
        perks: getModelPerks(row.support),
        clan: {
          rank: row.rank ?? 0,
          icon: row.icon ?? 0,
          title: row.title ?? "",
        },
      },
    ]),
  );
}
