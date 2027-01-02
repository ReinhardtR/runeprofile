import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Timestamp } from "@runeprofile/database";
import { AccountId } from "@runeprofile/domain/account";
import { CLAN_OWNER_RANK } from "@runeprofile/domain/clan";
import { NEEDED_MEMBERS } from "@runeprofile/domain/clan-member-checks";
import { ClanChange } from "@runeprofile/domain/clan-sync";

import { isNotBanned } from "../bans/bans-sql.ts";
import { isCalled } from "./clan-access-sql.ts";
import { Profile, profileColumns } from "./clan-syncs-sql.ts";

const ASKED_A_DAY = 8;

const Asked = Schema.Struct({
  clanName: Schema.String,
  ownerId: Schema.NullOr(AccountId),
  now: Timestamp.Timestamp,
});

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /**
   * Others are too new to believe: anyone can make a profile that says to be in
   * a clan. We know this since December 2026, and nobody knew of these checks
   * before the second day of 2027.
   */
  const isKnown = sql`(
    accounts.created_at < now() - interval '30 days'
    and ${isNotBanned(sql)}
    and exists (
      select from clan_reports
      where clan_reports.account_id = accounts.id
        and lower(clan_reports.clan_name) = lower(accounts.clan_name)
        and first_reported_at < greatest(
          now() - interval '30 days', timestamp '2027-01-02'
        )
    )
  )`;

  /**
   * The clan of a player whose turn it is today. None when it has an owner or
   * staff who play, too few members to agree, or when we blocked it. Nor when it
   * had a competition, where who isn't in the clan can be hidden. Others get a
   * turn each day, so that someone with a few profiles can't be all of them.
   */
  const findAsked = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Asked,
      execute: (id) => sql`
        select
          me.clan_name,
          (select owner_id from clans where ${isCalled(sql, sql`me.clan_name`)}),
          now()::timestamp as now
        from accounts as me
        cross join lateral (
          select array(
            select accounts.id from accounts
            where lower(accounts.clan_name) = lower(me.clan_name)
              and accounts.updated_at > now() - interval '7 days'
              and ${isKnown}
            order by md5(
              accounts.id || current_date
                || (select seed from clan_member_check_seed)
            )
            limit ${ASKED_A_DAY}
          ) as ids
        ) as asked
        where me.id = ${id}
          and me.clan_name <> ''
          and not exists (
            select from clan_member_checks
            where account_id = me.id and taken_at >= current_date
          )
          and not exists (
            select from clans
            where ${isCalled(sql, sql`me.clan_name`)} and (
              blocked_at is not null
              or exists (select from competitions where clan_id = clans.id)
              or exists (
                select from accounts
                left join clan_staff
                  on account_id = accounts.id and clan_id = clans.id
                where lower(accounts.clan_name) = lower(me.clan_name)
                  and accounts.updated_at > now() - interval '30 days'
                  and (
                    account_id is not null
                    or owner_id = accounts.id and clan_rank = ${CLAN_OWNER_RANK}
                  )
                  and ${isNotBanned(sql)}
              )
            )
          )
          -- Those who still have the old name of a clan only didn't sync yet.
          and (
            exists (
              select from clans where ${isCalled(sql, sql`me.clan_name`)}
            )
            or not exists (
              select from clan_name_changes
              where lower(old_name) = lower(me.clan_name)
            )
          )
          and me.id = any(ids) and cardinality(ids) >= ${NEEDED_MEMBERS}
      `,
    }),
    Effect.orDie,
  );

  const findProfiles = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        clanName: Schema.String,
        takenAt: Timestamp.Timestamp,
      }),
      Result: Profile,
      execute: ({ clanName, takenAt }) => sql`
        select ${profileColumns(sql, takenAt)}
        from accounts
        where lower(clan_name) = ${clanName.toLowerCase()}
      `,
    }),
    Effect.orDie,
  );

  const save = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        clanName: Schema.String,
        missing: Schema.Array(AccountId),
        takenAt: Timestamp.Timestamp,
      }),
      execute: (check) => sql`
        insert into clan_member_checks ${sql.insert(check)}
      `,
    }),
    Effect.orDie,
  );

  /** Of who still is in the clan. */
  const findChecks = flow(
    SqlSchema.findAll({
      Request: Schema.String,
      Result: Schema.Struct({
        accountId: AccountId,
        takenAt: Timestamp.Timestamp,
        missing: Schema.Array(AccountId),
      }),
      execute: (clanName) => sql`
        select account_id, taken_at, missing
        from clan_member_checks as checks
        join accounts on accounts.id = account_id
        where lower(checks.clan_name) = ${clanName.toLowerCase()}
          and lower(accounts.clan_name) = lower(checks.clan_name)
          and taken_at > now() - interval '7 days'
          and ${isKnown}
      `,
    }),
    Effect.orDie,
  );

  /** When the hiscores last had these by our name for them, and not as less. */
  const findNames = flow(
    SqlSchema.findAll({
      Request: Schema.Array(AccountId),
      Result: Schema.Struct({ id: AccountId, seenAt: Timestamp.Timestamp }),
      execute: (ids) => sql`
        select account_id as id, xp_known_at as seen_at from hiscore_checks
        where account_id = any(${ids}::text[]) and xp_known_at is not null
      `,
    }),
    Effect.orDie,
  );

  /**
   * Not who synced meanwhile, nor who pays for the page of the clan, which would
   * be gone too. This is no sync, so `updated_at` stays.
   */
  const removeMembers = flow(
    SqlSchema.findAll({
      Request: Schema.fromJsonString(Schema.Array(ClanChange)),
      Result: Schema.Struct({ id: AccountId }),
      execute: (changes) => sql`
        update accounts set
          clan_name = null, clan_rank = null, clan_icon = null, clan_title = null
        from jsonb_to_recordset(${changes}::jsonb)
          as change ("accountId" text, "syncedAt" timestamp)
        where accounts.id = change."accountId"
          and updated_at = change."syncedAt"
          and not exists (
            select from clan_sponsors join clans on clans.id = clan_id
            where sponsor_id = accounts.id
              and ${isCalled(sql, sql`accounts.clan_name`)}
          )
        returning accounts.id
      `,
    }),
    Effect.orDie,
  );

  /** To put them back by hand, when it turns out to be wrong. */
  const keepRemoved = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        takenAt: Timestamp.Timestamp,
        removed: Schema.fromJsonString(Schema.Array(ClanChange)),
      }),
      execute: ({ accountId, takenAt, removed }) => sql`
        update clan_member_checks set removed = ${removed}
        where account_id = ${accountId} and taken_at = ${takenAt}
      `,
    }),
    Effect.orDie,
  );

  const forgetOld = flow(
    SqlSchema.void({
      Request: Schema.Void,
      execute: () => sql`
        delete from clan_member_checks
        where taken_at < now() - case
          when removed is null then interval '7 days'
          else interval '30 days'
        end
      `,
    }),
    Effect.orDie,
  );

  return {
    findAsked,
    findProfiles,
    save,
    findChecks,
    findNames,
    removeMembers,
    keepRemoved,
    forgetOld,
  };
});
