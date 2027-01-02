import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Timestamp } from "@runeprofile/database";
import { AccountId, StoredAccountType } from "@runeprofile/domain/account";
import { FORGOTTEN_AFTER_DAYS } from "@runeprofile/domain/hiscore-checks";

const Time = Schema.DateTimeUtcFromString;

/** For who has to sync first. Null is for who has no turn right now. */
export const ON_HOLD = "infinity";
/**
 * Instead of how often they were missing: the hiscores had numbers of someone
 * else. It stays until they sync, also while they have a turn because someone
 * opened their page.
 */
export const SOMEONE_ELSE = -1;

const ClaimedCheck = Schema.Struct({
  id: AccountId,
  username: Schema.String,
  pendingUsername: Schema.NullOr(Schema.String),
  accountType: StoredAccountType,
  /** The day their XP and kill counts are from. */
  totalsDay: Schema.String,
  updatedAt: Timestamp.Timestamp,
  /** Someone else says the name is theirs, or they have another one now. */
  isNameContested: Schema.Boolean,
  /** When we last knew their XP, if that isn't when they last changed. */
  xpKnownAt: Schema.NullOr(Timestamp.Timestamp),
  /** The last one that decided when the next one is. */
  confirmedAt: Schema.NullOr(Timestamp.Timestamp),
  /** The last one that found something they gained. */
  gainedAt: Schema.NullOr(Timestamp.Timestamp),
  /** How often in a row they weren't found, or `SOMEONE_ELSE`. */
  misses: Schema.Finite,
});
export interface ClaimedCheck extends Schema.Schema.Type<typeof ClaimedCheck> {}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** The numbers have to be this old before a check makes sense. */
  const minAge = sql`interval '1 day'`;
  const forgottenAfter = sql`make_interval(days => ${FORGOTTEN_AFTER_DAYS})`;

  /**
   * Whose turn it is. Nobody else gets them, until it took so long that this
   * must have stopped halfway.
   */
  const claim = flow(
    SqlSchema.findOneOption({
      Request: Schema.Void,
      Result: ClaimedCheck,
      execute: () => sql`
        update hiscore_checks
        set next_check_at = now() + interval '15 minutes'
        from accounts
        where accounts.id = account_id and account_id = (
          select account_id from hiscore_checks
          where next_check_at <= now()
          order by next_check_at
          limit 1
          for update skip locked
        )
        returning
          id,
          username,
          pending_username,
          account_type,
          coalesce(totals_day, updated_at::date)::text as totals_day,
          updated_at,
          pending_username is not null or exists (
            select from accounts as others
            where lower(others.pending_username) = lower(accounts.username)
          ) as is_name_contested,
          xp_known_at,
          confirmed_at,
          gained_at,
          misses
      `,
    }),
    Effect.orDie,
  );

  /** What isn't in here stays. */
  const save = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        nextCheckAt: Schema.NullOr(
          Schema.Union([Time, Schema.Literal(ON_HOLD)]),
        ),
        checkedAt: Schema.optionalKey(Time),
        xpKnownAt: Schema.optionalKey(Time),
        confirmedAt: Schema.optionalKey(Time),
        gainedAt: Schema.optionalKey(Time),
        misses: Schema.optionalKey(Schema.Int),
      }),
      execute: ({ accountId, ...check }) => sql`
        update hiscore_checks set ${sql.update(check)}
        where account_id = ${accountId}
      `,
    }),
    Effect.orDie,
  );

  /** For who had numbers of someone else, unless they synced since. */
  const keepOnHold = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        checkedAt: Time,
        xpKnownAt: Schema.optionalKey(Time),
      }),
      execute: ({ accountId, ...check }) => sql`
        update hiscore_checks
        set ${sql.update({ ...check, nextCheckAt: ON_HOLD })}
        where account_id = ${accountId} and misses = ${SOMEONE_ELSE}
      `,
    }),
    Effect.orDie,
  );

  /**
   * For someone whose page is opened. Does nothing when our numbers are recent,
   * or when they had a check today.
   */
  const request = flow(
    SqlSchema.void({
      Request: Schema.String,
      execute: (username) => sql`
        insert into hiscore_checks (account_id, next_check_at)
        select id, now() from accounts
        where lower(username) = ${username.toLowerCase()}
          and updated_at < now() - ${minAge}
          and coalesce(totals_day, updated_at::date) < current_date
        on conflict (account_id) do update set
          next_check_at = now(),
          misses = case
            when hiscore_checks.misses = ${SOMEONE_ELSE}
              or hiscore_checks.checked_at > (
                select updated_at from accounts
                where id = hiscore_checks.account_id
              ) then hiscore_checks.misses
            -- They synced since, so they get all their tries again.
            else 0
          end
        where (
            hiscore_checks.next_check_at is null
            or hiscore_checks.next_check_at > now() + interval '1 hour'
          )
          and (
            hiscore_checks.checked_at is null
            or hiscore_checks.checked_at < now() - interval '20 hours'
          )
      `,
    }),
    Effect.orDie,
  );

  /**
   * Within a day, to see whether these still have their name. Once a week for
   * who doesn't.
   */
  const requestNames = flow(
    SqlSchema.void({
      Request: Schema.Array(AccountId),
      execute: (ids) => sql`
        insert into hiscore_checks (account_id, next_check_at)
        select id, now() + random() * interval '20 hours' from accounts
        where id = any(${ids}::text[]) and updated_at < now() - ${minAge}
        on conflict (account_id) do update set
          next_check_at = least(hiscore_checks.next_check_at, excluded.next_check_at)
        where hiscore_checks.misses <> ${SOMEONE_ELSE}
          and (
            hiscore_checks.checked_at is null
            or hiscore_checks.checked_at < now() - interval '7 days'
          )
      `,
    }),
    Effect.orDie,
  );

  /** After their first check, that decides when the next one is. */
  const planStopped = flow(
    SqlSchema.void({
      Request: Schema.Void,
      execute: () => sql`
        insert into hiscore_checks (account_id, next_check_at)
        select id, least(
          now() + random() * interval '7 days',
          updated_at + ${forgottenAfter}
        ) from accounts
        where updated_at < now() - interval '7 days'
          and updated_at > now() - ${forgottenAfter}
        on conflict (account_id) do update
        set next_check_at = excluded.next_check_at, misses = 0
        where hiscore_checks.next_check_at is null
          -- They had none, or synced since the last one.
          and coalesce(hiscore_checks.checked_at < (
            select updated_at from accounts where id = hiscore_checks.account_id
          ), true)
      `,
    }),
    Effect.orDie,
  );

  /**
   * Each day, with everyone in the clan of a clan supporter. Not after numbers
   * of someone else: they weren't missing, and only a sync ends that.
   */
  const planSupporters = flow(
    SqlSchema.void({
      Request: Schema.Void,
      execute: () => sql`
        insert into hiscore_checks (account_id, next_check_at)
        select id, now() + random() * interval '20 hours' from accounts
        where updated_at < now() - ${minAge} and (
          id in (
            select account_id from supporters
            where is_early_supporter or patreon_tier is not null
          )
          or lower(clan_name) in (
            select lower(clan_name)
            from supporters join accounts on accounts.id = account_id
            where has_free_clan_perks
              or (patreon_tier = 'clan' and exists (
                select from clan_sponsors
                where sponsor_id = account_id
                  and clan_sponsors.patreon_user_id = supporters.patreon_user_id
              ))
          )
        )
        on conflict (account_id) do update set
          next_check_at = least(hiscore_checks.next_check_at, excluded.next_check_at)
        where hiscore_checks.misses <> ${SOMEONE_ELSE}
      `,
    }),
    Effect.orDie,
  );

  return {
    claim,
    save,
    keepOnHold,
    request,
    requestNames,
    planStopped,
    planSupporters,
  };
});
