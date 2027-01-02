import { Effect, Option, Schema, flow } from "effect";
import { SqlClient, SqlSchema, type Statement } from "effect/sql";

import { Timestamp } from "@runeprofile/database";
import { AccountId } from "@runeprofile/domain/account";
import { RosterTitles } from "@runeprofile/domain/clan-roster";
import { ClanChange, ClanFields } from "@runeprofile/domain/clan-sync";
import { NO_SEARCH, NameSearch } from "@runeprofile/domain/name-search";

import { isNotBanned } from "../bans/bans-sql.ts";
import { isCalled } from "./clan-access-sql.ts";
import { Members } from "./clan-rosters-sql.ts";

const Ids = Schema.Array(AccountId);

const MAX_SHOWN = 200;

const State = Schema.Struct({
  now: Timestamp.Timestamp,
  ownerId: Schema.NullOr(AccountId),
  /** False until a list was applied, and after that was undone. */
  hasRoster: Schema.Boolean,
  hadOneThisHour: Schema.Boolean,
});

export const Profile = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  pendingUsername: Schema.NullOr(Schema.String),
  syncedAt: Schema.String,
  clan: ClanFields,
  joinedOn: Schema.NullOr(Schema.String),
  hasSyncedSince: Schema.Boolean,
  isNameTaken: Schema.Boolean,
});

const Waiting = Schema.Struct({
  id: Schema.Int,
  members: Members,
  titles: RosterTitles,
  startedBy: Schema.NullOr(AccountId),
  /** Null for who has no profile anymore. */
  by: Schema.NullOr(Schema.String),
  takenAt: Timestamp.Timestamp,
});
export interface Waiting extends Schema.Schema.Type<typeof Waiting> {}

/** One whose missing members we look for on the hiscores first. */
const Checking = Schema.Struct({
  ...Waiting.fields,
  clanId: Schema.Int,
  search: NameSearch,
});
export interface Checking extends Schema.Schema.Type<typeof Checking> {}

/** The ones that nothing was decided on. */
export const isOpen = (sql: SqlClient.SqlClient) =>
  sql`status in ('checking', 'waiting')`;

const Done = Schema.Struct({
  id: Schema.Int,
  status: Schema.Literals(["applied", "dismissed", "undone"]),
  changes: Schema.Array(ClanChange),
  by: Schema.NullOr(Schema.String),
  takenAt: Timestamp.Timestamp,
  undoneAt: Schema.NullOr(Timestamp.Timestamp),
});

const One = Schema.Struct({ id: Schema.Int, clanId: Schema.Int });

const ChangedPlayer = Schema.Struct({
  id: AccountId,
  username: Schema.String,
  isInClan: Schema.Boolean,
});
export interface ChangedPlayer extends Schema.Schema.Type<
  typeof ChangedPlayer
> {}

const clanFields = (sql: SqlClient.SqlClient) => sql`json_build_object(
  'clanName', clan_name,
  'rank', clan_rank,
  'icon', clan_icon,
  'title', clan_title
)`;

/** A `Profile`, for a query on `accounts`. */
export const profileColumns = (
  sql: SqlClient.SqlClient,
  takenAt: string,
): Statement.Fragment => sql`
  accounts.id as account_id,
  username,
  pending_username,
  updated_at::text as synced_at,
  ${clanFields(sql)} as clan,
  (
    select joined_on::text from clan_reports
    where account_id = accounts.id
      and lower(clan_reports.clan_name) = lower(accounts.clan_name)
      and joined_on is not null
    order by reported_at desc
    limit 1
  ) as joined_on,
  updated_at > ${takenAt}::timestamp as has_synced_since,
  exists (
    select from accounts as other
    where lower(other.pending_username) = lower(accounts.username)
      and other.id <> accounts.id
  ) as is_name_taken
`;

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const clanOf = clanFields(sql);
  const startedBy = sql`(
    select username from accounts
    where id = started_by and ${isNotBanned(sql)}
  )`;

  const findState = flow(
    SqlSchema.findOne({
      Request: Schema.Int,
      Result: State,
      execute: (clanId) => sql`
        select
          now()::timestamp as now,
          owner_id,
          clan_rosters.clan_id is not null as has_roster,
          coalesce(
            greatest(
              clan_rosters.taken_at,
              (select max(created_at) from clan_syncs where clan_id = clans.id)
            ) > now() - interval '1 hour',
            false
          ) as had_one_this_hour
        from clans
        left join clan_rosters
          on clan_rosters.clan_id = clans.id and undone_at is null
        where clans.id = ${clanId}
      `,
    }),
    Effect.orDie,
  );

  /** For a transaction, in an order that two of them can't wait for each other. */
  const lockMembers = flow(
    SqlSchema.findAll({
      Request: Schema.Int,
      Result: Schema.Struct({ id: AccountId }),
      execute: (clanId) => sql`
        select accounts.id
        from accounts join clans on ${isCalled(sql, sql`clan_name`)}
        where clans.id = ${clanId}
        order by accounts.id
        for no key update of accounts
      `,
    }),
    Effect.orDie,
  );

  const lockPlayers = flow(
    SqlSchema.void({
      Request: Ids,
      execute: (ids) => sql`
        select from accounts where id = any(${ids}::text[])
        order by id for no key update
      `,
    }),
    Effect.orDie,
  );

  /** Not part of the lock: a query that waits doesn't see what it waited for. */
  const findProfiles = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        clanId: Schema.Int,
        takenAt: Timestamp.Timestamp,
        /** Only these. */
        ids: Schema.NullOr(Ids),
      }),
      Result: Profile,
      execute: ({ clanId, takenAt, ids }) => sql`
        select ${profileColumns(sql, takenAt)}
        from accounts join clans on ${isCalled(sql, sql`clan_name`)}
        where clans.id = ${clanId}
          and (${ids}::text[] is null or accounts.id = any(${ids}::text[]))
        order by lower(username)
      `,
    }),
    Effect.orDie,
  );

  const findNow = flow(
    SqlSchema.findAll({
      Request: Ids,
      Result: Schema.Struct({
        accountId: AccountId,
        syncedAt: Schema.String,
        clan: Schema.NullOr(ClanFields),
      }),
      execute: (ids) => sql`
        select
          id as account_id,
          updated_at::text as synced_at,
          case when clan_name <> '' then ${clanOf} end as clan
        from accounts
        where id = any(${ids}::text[]) and ${isNotBanned(sql)}
      `,
    }),
    Effect.orDie,
  );

  /** This is no sync, so `updated_at` stays. */
  const saveClans = flow(
    SqlSchema.void({
      Request: Schema.fromJsonString(
        Schema.Array(
          Schema.Struct({
            accountId: AccountId,
            clan: Schema.NullOr(ClanFields),
          }),
        ),
      ),
      execute: (players) => sql`
        update accounts set
          clan_name = clan->>'clanName',
          clan_rank = (clan->>'rank')::int,
          clan_icon = (clan->>'icon')::int,
          clan_title = clan->>'title'
        from jsonb_to_recordset(${players}::jsonb)
          as player ("accountId" text, clan jsonb)
        where accounts.id = player."accountId"
      `,
    }),
    Effect.orDie,
  );

  const findWaiting = flow(
    SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Waiting,
      execute: (clanId) => sql`
        select id, members, titles, started_by, ${startedBy} as by, taken_at
        from clan_syncs
        where clan_id = ${clanId} and status = 'waiting'
      `,
    }),
    Effect.orDie,
  );

  const checkingColumns = sql`
    id, clan_id, members, titles, started_by, ${startedBy} as by, taken_at,
    changes as search
  `;

  const findChecking = flow(
    SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Checking,
      execute: (id) => sql`
        select ${checkingColumns} from clan_syncs
        where id = ${id} and status = 'checking'
      `,
    }),
    Effect.orDie,
  );

  /** Oldest first. */
  const findAllChecking = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: Schema.Struct({ id: Schema.Int, clanId: Schema.Int }),
      execute: () => sql`
        select id, clan_id from clan_syncs
        where status = 'checking'
        order by id
        limit ${MAX_SHOWN}
      `,
    }),
    Effect.orDie,
  );

  const findCheckingOf = flow(
    SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Checking,
      execute: (clanId) => sql`
        select ${checkingColumns} from clan_syncs
        where clan_id = ${clanId} and status = 'checking'
        order by id desc
        limit 1
      `,
    }),
    Effect.orDie,
  );

  /** What we know by the last list that nobody decided on. */
  const findSearch = flow(
    SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ search: NameSearch }),
      execute: (clanId) => sql`
        select changes as search from clan_syncs
        where clan_id = ${clanId}
          and ${isOpen(sql)}
          and jsonb_typeof(changes) = 'object'
        order by id desc
        limit 1
      `,
    }),
    Effect.orDie,
    Effect.map(
      Option.match({ onNone: () => NO_SEARCH, onSome: ({ search }) => search }),
    ),
  );

  const saveSearch = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        id: Schema.Int,
        search: Schema.fromJsonString(NameSearch),
      }),
      execute: ({ id, search }) => sql`
        update clan_syncs set changes = ${search}
        where id = ${id} and status = 'checking'
      `,
    }),
    Effect.orDie,
  );

  const startWaiting = flow(
    SqlSchema.void({
      Request: Schema.Int,
      execute: (id) => sql`
        update clan_syncs set status = 'waiting'
        where id = ${id} and status = 'checking'
      `,
    }),
    Effect.orDie,
  );

  const removeOpen = flow(
    SqlSchema.void({
      Request: Schema.Int,
      execute: (clanId) => sql`
        delete from clan_syncs where clan_id = ${clanId} and ${isOpen(sql)}
      `,
    }),
    Effect.orDie,
  );

  const addOpen = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        status: Schema.Literals(["checking", "waiting"]),
        clanId: Schema.Int,
        search: Schema.fromJsonString(NameSearch),
        members: Schema.fromJsonString(Members),
        titles: Schema.fromJsonString(RosterTitles),
        startedBy: AccountId,
        takenAt: Timestamp.Timestamp,
      }),
      execute: ({ search, ...list }) => sql`
        insert into clan_syncs ${sql.insert({ ...list, changes: search })}
      `,
    }),
    Effect.orDie,
  );

  /**
   * Who left isn't staff anymore. For good, also when they come back or the list
   * is undone.
   */
  const addApplied = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        clanId: Schema.Int,
        changes: Schema.fromJsonString(Schema.Array(ClanChange)),
        leavers: Ids,
        startedBy: Schema.NullOr(AccountId),
        takenAt: Timestamp.Timestamp,
      }),
      execute: ({ clanId, changes, leavers, startedBy, takenAt }) => sql`
        with removed as (
          delete from clan_staff
          where clan_id = ${clanId} and account_id = any(${leavers}::text[])
          returning account_id
        )
        insert into clan_syncs (
          clan_id, status, changes, removed_staff, started_by, taken_at,
          applied_at
        ) values (
          ${clanId}, 'applied', ${changes},
          array(select account_id from removed), ${startedBy}, ${takenAt}, now()
        )
      `,
    }),
    Effect.orDie,
  );

  const dismiss = flow(
    SqlSchema.findOneOption({
      Request: One,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: ({ id, clanId }) => sql`
        update clan_syncs set
          status = 'dismissed', changes = '[]', members = null, titles = null
        where id = ${id} and clan_id = ${clanId} and status = 'waiting'
        returning id
      `,
    }),
    Effect.orDie,
  );

  /** None for one that isn't there, or that was undone already. */
  const undo = flow(
    SqlSchema.findOneOption({
      Request: One,
      Result: Schema.Struct({ changes: Schema.Array(ClanChange) }),
      execute: ({ id, clanId }) => sql`
        update clan_syncs set status = 'undone', undone_at = now()
        where id = ${id} and clan_id = ${clanId} and status = 'applied'
        returning changes
      `,
    }),
    Effect.orDie,
  );

  /**
   * Latest first. Someone could fill a month with lists that change everyone,
   * and all of those are more than a worker can hold.
   */
  const findDone = flow(
    SqlSchema.findAll({
      Request: Schema.Int,
      Result: Done,
      execute: (clanId) => sql`
        select
          id, status, changes, ${startedBy} as by, taken_at, undone_at
        from clan_syncs
        where clan_id = ${clanId} and not ${isOpen(sql)}
        order by id desc
        limit ${MAX_SHOWN}
      `,
    }),
    Effect.orDie,
  );

  /**
   * And for a month what removed someone, so that it can be undone, or staff, so
   * that a claim on the clan waits for them.
   */
  const keepLatest = flow(
    SqlSchema.void({
      Request: Schema.Struct({ clanId: Schema.Int, count: Schema.Int }),
      execute: ({ clanId, count }) => sql`
        delete from clan_syncs where id in (
          select id from clan_syncs
          where clan_id = ${clanId} and not ${isOpen(sql)}
          order by id desc
          offset ${count}
        ) and not (
          coalesce(applied_at > now() - interval '30 days', false)
          and (
            removed_staff <> '{}'
            or status = 'applied'
              and jsonb_path_exists(changes, '$[*] ? (@.after == null)')
          )
        )
      `,
    }),
    Effect.orDie,
  );

  const findPlayers = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ clanId: Schema.Int, ids: Ids }),
      Result: ChangedPlayer,
      execute: ({ clanId, ids }) => sql`
        select
          accounts.id,
          username,
          coalesce(${isCalled(sql, sql`clan_name`)}, false) as is_in_clan
        from accounts join clans on clans.id = ${clanId}
        where accounts.id = any(${ids}::text[]) and ${isNotBanned(sql)}
      `,
    }),
    Effect.orDie,
  );

  /** Who of the clan has another name since a few days, by their names here. */
  const findNewNames = flow(
    SqlSchema.findAll({
      Request: Schema.Int,
      Result: Schema.Struct({ before: Schema.String, now: Schema.String }),
      execute: (clanId) => sql`
        select distinct on (lower(username)) old_name as before, username as now
        from accounts
        join clans on ${isCalled(sql, sql`clan_name`)}
        join name_changes on name_changes.account_id = accounts.id
        where clans.id = ${clanId}
          and changed_at > now() - interval '7 days'
          and lower(new_name) = lower(username)
          and lower(old_name) <> lower(username)
          and ${isNotBanned(sql)}
        order by lower(username), changed_at desc
      `,
    }),
    Effect.orDie,
  );

  const findLastSync = flow(
    SqlSchema.findOne({
      Request: Schema.Int,
      Result: Schema.Struct({ at: Schema.NullOr(Timestamp.Timestamp) }),
      execute: (clanId) => sql`
        select greatest(
          (select taken_at from clan_rosters where clan_id = ${clanId}),
          (select max(taken_at) from clan_syncs where clan_id = ${clanId})
        ) as at
      `,
    }),
    Effect.orDie,
  );

  /**
   * When competitions of a player start and end in the next day: those they are
   * in, and the ones that their clan planned.
   */
  const findSyncTimes = flow(
    SqlSchema.findAll({
      Request: AccountId,
      Result: Schema.Struct({ at: Timestamp.Timestamp }),
      execute: (id) => sql`
        with theirs as (
          select starts_at, ends_at
          from competition_players as players
          join competitions on competitions.id = competition_id
          join clans on clans.id = clan_id
          where account_id = ${id}
            and not is_excluded
            and settled_at is null
            and ends_at > now()
            and blocked_at is null
          union all
          select starts_at, ends_at
          from accounts
          join clans on ${isCalled(sql, sql`clan_name`)}
          join competitions on clan_id = clans.id
          where accounts.id = ${id}
            and settled_at is null
            and starts_at > now()
            and blocked_at is null
        )
        select distinct at
        from theirs
        cross join lateral unnest(array[starts_at, ends_at]) as times (at)
        where at > now() and at <= now() + interval '1 day'
          and not exists (select from bans where account_id = ${id})
        order by at
      `,
    }),
    Effect.orDie,
  );

  return {
    findState,
    lockMembers,
    lockPlayers,
    findProfiles,
    findNow,
    saveClans,
    findWaiting,
    findChecking,
    findAllChecking,
    findCheckingOf,
    findSearch,
    saveSearch,
    startWaiting,
    removeOpen,
    addOpen,
    addApplied,
    dismiss,
    undo,
    findDone,
    keepLatest,
    findPlayers,
    findNewNames,
    findLastSync,
    findSyncTimes,
  };
});
