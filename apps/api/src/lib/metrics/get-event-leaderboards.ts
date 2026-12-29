import { sql } from "drizzle-orm";

import { Database } from "@runeprofile/db";
import {
  AccountTypes,
  Cosmetics,
  FrontpageEvent,
  SupportTier,
  isFrontpageEventLive,
} from "@runeprofile/runescape";

import { getNamePerks } from "~/lib/supporters/supporters";

const LEADERBOARD_SIZE = 10;

// The frontpage reads leaderboards from KV; the cron keeps them fresh. Never
// compute them per request — on a small Postgres instance one run is several
// seconds of random heap reads, and the per-colo edge cache multiplied that
// into ~20% of all database time during The Fractured Archive.
export const EVENT_LEADERBOARDS_REFRESH_SECONDS = 60 * 60;

export function eventLeaderboardsKvKey(event: FrontpageEvent) {
  return `event-leaderboards:${event.name}`;
}

export type EventLeaderboardEntry = {
  username: string;
  accountType: (typeof AccountTypes)[number];
  perks: ReturnType<typeof getNamePerks>;
  obtained: number;
  quantity: number;
  items: { id: number; quantity: number }[];
};

export type EventLeaderboards = {
  clog: EventLeaderboardEntry[];
  purples: EventLeaderboardEntry[];
};

// What the cron stores and the route serves: the boards plus when they were
// computed, for the frontpage's "Updated x mins ago" note. null until the
// first cron run.
export type CachedEventLeaderboards = EventLeaderboards & {
  updatedAt: string | null;
};

type Row = {
  board: "clog" | "purples";
  username: string;
  account_type: number;
  obtained: number;
  quantity: number;
  items: { id: number; quantity: number }[];
  cosmetics: Cosmetics | null;
  is_early_supporter: boolean | null;
  patreon_tier: SupportTier | null;
};

// Both boards in one statement: the event items are read once into a
// materialized per-account aggregate, then each board takes its own top N.
// The Collection Log board ranks by unique clog items obtained, Purples by the
// summed quantity of purples. Ties go to whoever got their latest new board
// item first.
//
// The event has an index with only the players who have one of its items: see
// FRONTPAGE_EVENT. Without it this reads every player's row: right, but slow.
export async function getEventLeaderboards(
  db: Database,
  event: FrontpageEvent,
): Promise<EventLeaderboards> {
  const clogIds = event.clogItemIds;
  const purpleIds = event.purpleItemIds;
  const allIds = [...new Set([...clogIds, ...purpleIds])];

  if (allIds.length === 0) return { clog: [], purples: [] };

  const clogArr = sql`${`{${clogIds.join(",")}}`}::int[]`;
  const purpleArr = sql`${`{${purpleIds.join(",")}}`}::int[]`;
  // In the query itself instead of as a parameter, and in this order, or Postgres
  // can't tell that the index is about the same items.
  const allArr = sql.raw(`'{${allIds.join(",")}}'::int[]`);

  const result = await db.execute(sql`
    with per_account as materialized (
      select
        p.account_id,
        (count(*) filter (where i.id = any(${clogArr})))::int as obtained,
        max(i.logged_at) filter (where i.id = any(${clogArr})) as clog_last,
        coalesce(sum(i.quantity) filter (where i.id = any(${purpleArr})), 0)::int as quantity,
        max(i.logged_at) filter (where i.id = any(${purpleArr})) as purple_last,
        json_agg(json_build_object('id', i.id, 'quantity', i.quantity)) as items
      from player_items p, unnest(p.ids, p.quantities, p.logged_at) i(id, quantity, logged_at)
      where p.ids && ${allArr} and i.id = any(${allArr}) and i.quantity > 0
      group by p.account_id
    )
    (
      select 'clog' as board, a.username, a.account_type, p.obtained, p.quantity, p.items,
        s.cosmetics, s.is_early_supporter, s.patreon_tier
      from per_account p
      join accounts a on a.id = p.account_id
      left join supporters s on s.account_id = p.account_id
      where p.obtained > 0 and not exists (select 1 from bans b where b.account_id = a.id)
      order by p.obtained desc, p.clog_last asc, a.username asc
      limit ${LEADERBOARD_SIZE}
    )
    union all
    (
      select 'purples' as board, a.username, a.account_type, p.obtained, p.quantity, p.items,
        s.cosmetics, s.is_early_supporter, s.patreon_tier
      from per_account p
      join accounts a on a.id = p.account_id
      left join supporters s on s.account_id = p.account_id
      where p.quantity > 0 and not exists (select 1 from bans b where b.account_id = a.id)
      order by p.quantity desc, p.purple_last asc, a.username asc
      limit ${LEADERBOARD_SIZE}
    )
  `);

  // postgres-js returns the rows directly, pglite (tests) wraps them.
  const rows = (
    Array.isArray(result) ? result : (result as { rows: unknown[] }).rows
  ) as Row[];

  const toEntry = (row: Row, itemIds: number[]): EventLeaderboardEntry => ({
    username: row.username,
    accountType:
      AccountTypes.find((type) => type.id === row.account_type) ||
      AccountTypes[0],
    perks: getNamePerks({
      cosmetics: row.cosmetics ?? {},
      isEarlySupporter: !!row.is_early_supporter,
      patreonTier: row.patreon_tier,
    }),
    obtained: row.obtained,
    quantity: row.quantity,
    // json_agg has no order and spans both boards' items; return just this
    // board's items, in the event's display order.
    items: row.items
      .filter((item) => itemIds.includes(item.id))
      .sort((a, b) => itemIds.indexOf(a.id) - itemIds.indexOf(b.id)),
  });

  // union all doesn't guarantee each branch's order survives; re-sort.
  const board = (name: Row["board"], itemIds: number[]) =>
    rows
      .filter((row) => row.board === name)
      .map((row) => toEntry(row, itemIds));

  return {
    clog: sortEntries(board("clog", clogIds), "obtained"),
    purples: sortEntries(board("purples", purpleIds), "quantity"),
  };
}

// Stable sort by the board's primary metric only — the SQL already applied the
// tie-breakers, and a stable sort keeps them.
function sortEntries(
  entries: EventLeaderboardEntry[],
  by: "obtained" | "quantity",
) {
  return entries.sort((a, b) => b[by] - a[by]);
}

// Run by the cron. Writes the boards to KV so requests never hit Postgres.
export async function refreshEventLeaderboards(
  db: Database,
  kv: KVNamespace,
  event: FrontpageEvent | null,
) {
  if (!event || !isFrontpageEventLive(event)) return;

  const leaderboards: CachedEventLeaderboards = {
    ...(await getEventLeaderboards(db, event)),
    updatedAt: new Date().toISOString(),
  };

  await kv.put(eventLeaderboardsKvKey(event), JSON.stringify(leaderboards), {
    // Outlives a couple of missed cron runs, but not a finished event.
    expirationTtl: EVENT_LEADERBOARDS_REFRESH_SECONDS * 4,
  });
}
