import { eq, sql } from "drizzle-orm";

import { Database, accounts, hiscoreChecks, supporters } from "@runeprofile/db";

import {
  FORGOTTEN_AFTER_DAYS,
  WEEKLY,
  getWaitDays,
} from "~/lib/hiscores/schedule";

/** How long a check may take before someone else gets to try. */
const CLAIM_MINUTES = 15;

const DAY_MINUTES = 24 * 60;

/** The numbers have to be this old before a check makes sense. */
const MIN_AGE = sql`interval '1 day'`;

/** Players whose turn it is. They are taken until the claim runs out. */
export async function claimChecks(db: Database, limit: number) {
  const claimed = await db.execute<{ account_id: string }>(sql`
    update ${hiscoreChecks}
    set next_check_at = now() + ${CLAIM_MINUTES} * interval '1 minute'
    where account_id in (
      select account_id from ${hiscoreChecks}
      where next_check_at <= now()
      order by next_check_at
      limit ${limit}
      for update skip locked
    )
    returning account_id
  `);
  // The driver gives the rows, the one in the tests an object with them.
  const rows = Array.isArray(claimed)
    ? claimed
    : (claimed as unknown as { rows: Array<{ account_id: string }> }).rows;
  return rows.map((row) => row.account_id);
}

/**
 * Asks for a check of a player whose profile someone opened. Does nothing when
 * the numbers are recent, or they were already checked today.
 */
export const requestCheck = (db: Database, username: string) =>
  db.execute(sql`
    insert into ${hiscoreChecks} (account_id, next_check_at)
    select id, now() from ${accounts}
    where lower(username) = ${username.toLowerCase()}
      and updated_at < now() - ${MIN_AGE}
      and coalesce(totals_day, updated_at::date) < current_date
    on conflict (account_id) do update set
      next_check_at = now(),
      -- They synced since, so they get all their tries again.
      misses = case
        when ${hiscoreChecks.checkedAt} > (
          select updated_at from ${accounts} where id = ${hiscoreChecks.accountId}
        ) then ${hiscoreChecks.misses} else 0 end
    where (${hiscoreChecks.nextCheckAt} is null
        or ${hiscoreChecks.nextCheckAt} > now() + interval '1 hour')
      and (${hiscoreChecks.checkedAt} is null
        or ${hiscoreChecks.checkedAt} < now() - interval '20 hours')
  `);

/**
 * Once a day: gives everyone who needs checks a turn. That's supporters and
 * members of a supporter's clan every day, and players who stopped syncing for
 * the first time. After that a check decides when the next one is. Spread out,
 * so they don't all come at once.
 */
export async function planChecks(db: Database) {
  await db.execute(sql`
    insert into ${hiscoreChecks} (account_id, next_check_at)
    select id, now() + random() * interval '7 days' from ${accounts}
    where updated_at < now() - interval '7 days'
      and updated_at > now() - ${FORGOTTEN_AFTER_DAYS} * interval '1 day'
    on conflict (account_id) do update
    set next_check_at = excluded.next_check_at, misses = 0
    where ${hiscoreChecks.nextCheckAt} is null
      -- They synced since they were given up on.
      and ${hiscoreChecks.checkedAt} < (
        select updated_at from ${accounts} where id = ${hiscoreChecks.accountId}
      )
  `);
  await db.execute(sql`
    insert into ${hiscoreChecks} (account_id, next_check_at)
    select id, now() + random() * interval '20 hours' from ${accounts}
    where updated_at < now() - ${MIN_AGE} and (
      id in (
        select account_id from ${supporters}
        where is_early_supporter or patreon_tier is not null
      )
      or lower(clan_name) in (
        select lower(a.clan_name) from ${supporters} s
        join ${accounts} a on a.id = s.account_id
        where s.has_free_clan_perks
          or (s.patreon_tier = 'clan' and s.has_patreon_clan_page)
      )
    )
    on conflict (account_id) do update
    set next_check_at = least(${hiscoreChecks.nextCheckAt}, excluded.next_check_at)
  `);
}

export type CheckOutcome =
  /** The hiscores had nothing to say, so soon again. */
  | { type: "retry"; afterMinutes: number; misses?: number }
  /** No use to try again until something changes. */
  | { type: "give_up"; misses?: number }
  | { type: "checked"; hasGained: boolean }
  /** Two players say the name is theirs, so there is no telling who it is. */
  | { type: "contested" }
  /** The plugin was first, so there was nothing to ask. */
  | { type: "synced" };

export async function planNextCheck(
  db: Database,
  player: {
    id: string;
    updatedAt: string;
    gainedAt: string | null;
    confirmedAt: string | null;
  },
  outcome: CheckOutcome,
) {
  const save = (values: Partial<typeof hiscoreChecks.$inferInsert>) =>
    db
      .update(hiscoreChecks)
      .set(values)
      .where(eq(hiscoreChecks.accountId, player.id));
  const now = new Date();
  const inMinutes = (minutes: number) =>
    toTimestamp(new Date(now.getTime() + minutes * 60_000));

  if (outcome.type === "retry") {
    return save({
      nextCheckAt: inMinutes(outcome.afterMinutes),
      ...(outcome.misses !== undefined && { misses: outcome.misses }),
    });
  }
  if (outcome.type === "give_up") {
    return save({
      nextCheckAt: null,
      checkedAt: toTimestamp(now),
      misses: outcome.misses ?? 0,
    });
  }
  if (outcome.type === "contested") {
    return save({
      nextCheckAt: inMinutes(WEEKLY * DAY_MINUTES),
      checkedAt: toTimestamp(now),
    });
  }
  if (outcome.type === "synced") {
    return save({ nextCheckAt: inMinutes(WEEKLY * DAY_MINUTES), misses: 0 });
  }
  const syncedAt = fromTimestamp(player.updatedAt);
  const toTime = (timestamp: string | null) =>
    timestamp ? fromTimestamp(timestamp) : 0;
  const confirmedAt = toTime(player.confirmedAt);
  const waitDays = getWaitDays(
    {
      lastSeenAt: Math.max(syncedAt, toTime(player.gainedAt)),
      knownAt: Math.max(syncedAt, confirmedAt),
      isChecked: confirmedAt > syncedAt,
    },
    outcome.hasGained,
    now,
  );
  return save({
    nextCheckAt: waitDays === null ? null : inMinutes(waitDays * DAY_MINUTES),
    checkedAt: toTimestamp(now),
    confirmedAt: toTimestamp(now),
    misses: 0,
    ...(outcome.hasGained && { gainedAt: toTimestamp(now) }),
  });
}

// Postgres gives and takes timestamps in UTC, without saying so.
const toTimestamp = (date: Date) =>
  date.toISOString().slice(0, 23).replace("T", " ");
export const fromTimestamp = (timestamp: string) =>
  Date.parse(`${timestamp.replace(" ", "T")}Z`);
