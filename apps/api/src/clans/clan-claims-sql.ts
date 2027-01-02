import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema, type Statement } from "effect/sql";

import { ClanOwnerCheck } from "@runeprofile/contract/admin-rpc";
import { AccountId } from "@runeprofile/domain/account";
import { CLAN_OWNER_RANK, ClanClaimStatus } from "@runeprofile/domain/clan";
import { ClaimEvidence } from "@runeprofile/domain/clan-claims";

import { isNotBanned } from "../bans/bans-sql.ts";
import { isCalled } from "./clan-access-sql.ts";

const Clan = Schema.Struct({
  id: Schema.Int,
  name: Schema.String,
  ownerId: Schema.NullOr(AccountId),
  isBlocked: Schema.Boolean,
  /** False once another clan got it. */
  hasName: Schema.Boolean,
});
export interface Clan extends Schema.Schema.Type<typeof Clan> {}

const Evidence = Schema.Struct({
  ...ClaimEvidence.fields,
  named: ClanOwnerCheck.fields.named,
});

const Claim = Schema.Struct({ accountId: AccountId, clanId: Schema.Int });

/** How someone got a clan, or theirs got its name. */
const GivenBy = Schema.Literals(["members", "time", "admin"]);
export type GivenBy = typeof GivenBy.Type;

const Move = Schema.Struct({
  /** The clan that gets the name. */
  from: Clan,
  /** The one that has it now. */
  to: Clan,
  givenBy: GivenBy,
});

/** `nameKey` of the domain, in a query. */
export const nameKey = (sql: SqlClient.SqlClient, name: Statement.Fragment) =>
  sql`lower(trim(translate(${name}, ${"_-\u00a0"}, '   ')))`;

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const monthAgo = sql`(now() - interval '30 days')`;

  const clanColumns = sql`
    clans.id,
    clans.name,
    owner_id,
    blocked_at is not null as is_blocked,
    name_lost_at is null as has_name
  `;

  /**
   * The clan that this player claimed, when it has another name now: they still
   * joined it on the same day. Not when they reported the old name only on that
   * day, as they could have left it and joined another. Also when it lost the
   * name that it still has in the game.
   */
  const renamedClan = (id: string) => sql`
    select ${clanColumns}
    from clans join accounts on accounts.id = owner_id
    where owner_id = ${id} and clan_name <> '' and case
      when lower(clans.name) = lower(clan_name) then name_lost_at is not null
      else exists (
        select from clan_reports as now
        join clan_reports as before using (account_id)
        where account_id = accounts.id
          and lower(now.clan_name) = lower(accounts.clan_name)
          and lower(before.clan_name) = lower(clans.name)
          and before.joined_on = now.joined_on
          and before.reported_at::date > before.joined_on
      )
    end
  `;

  const findEvidence = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Evidence,
      execute: (id) => sql`
        with claimant as (
          select
            lower(clan_name) as clan,
            ${nameKey(sql, sql`username`)} as name,
            created_at < ${monthAgo} and not exists (
              select from name_changes
              where account_id = accounts.id and changed_at > ${monthAgo}
            ) as is_known_player
          from accounts where id = ${id}
        ), names as (
          select clan, true as is_new from claimant
          union all
          -- Who is still in the one it was can know that it isn't the same. But
          -- not when another clan has that name now.
          select lower(renamed.name), false from (${renamedClan(id)}) as renamed
          where has_name
        ), this_clan as (
          select id from claimant join clans on ${isCalled(sql, sql`clan`)}
        ), staff as (
          select account_id as id from clan_staff
          join this_clan on id = clan_id
          union
          select unnest(removed_staff)
          from clan_syncs join this_clan on this_clan.id = clan_id
          where applied_at > ${monthAgo}
        ), people as (
          select accounts.id, clan, is_new as is_member, clan_rank
          from names join accounts on lower(accounts.clan_name) = clan
          union all
          -- Taken off by what members see. Anyone can make that up, so it
          -- changes nothing here until their own game says that they left.
          select accounts.id, clan, is_new, (change->'before'->>'rank')::int
          from names
          join clan_member_checks as checks on lower(checks.clan_name) = clan
          cross join lateral jsonb_array_elements(removed) as change
          join accounts
            on accounts.id = change->>'accountId'
            and accounts.clan_name is null
            and accounts.updated_at = (change->>'syncedAt')::timestamp
          union all
          -- Taken off by a list, maybe of the one who wants the clan.
          select accounts.id, clan, false, null
          from names
          join clan_reports on lower(clan_reports.clan_name) = clan
          join accounts
            on accounts.id = account_id and accounts.clan_name is null
          where not exists (
            select from clan_reports as later
            where later.account_id = accounts.id
              and later.reported_at > clan_reports.reported_at
          )
          union all
          select accounts.id, clan, false, null
          from claimant cross join staff join accounts using (id)
          where clan_name is null
        ), members as (
          select
            accounts.username,
            is_member,
            is_owner,
            accounts.created_at < ${monthAgo} as is_known,
            clan = (select clan from claimant)
              and accounts.id in (select id from staff) as is_staff,
            owner_name,
            ${nameKey(sql, sql`owner_name`)} as owner
          from (
            select
              id,
              clan,
              bool_or(is_member) as is_member,
              coalesce(bool_or(clan_rank = ${CLAN_OWNER_RANK}), false)
                as is_owner
            from people
            group by id, clan
          ) as person
          join accounts using (id)
          left join lateral (
            select owner_name from clan_reports
            where account_id = accounts.id
              and lower(clan_reports.clan_name) = clan
              and reported_at > ${monthAgo}
            order by reported_at desc
            limit 1
          ) as report on true
          where accounts.id <> ${id}
            and accounts.updated_at > ${monthAgo}
            and ${isNotBanned(sql)}
        )
        select
          is_known_player,
          (
            select count(*) from members
            where owner = name and is_known and is_member
          )::int as agree,
          (select count(*) from members where owner <> name)::int as disagree,
          (
            select count(*) from members where owner is null and is_member
          )::int as silent,
          (
            select count(*) from members where owner is null and is_staff
          )::int as silent_staff,
          array(
            select username from members where is_owner order by lower(username)
          ) as other_owners,
          (
            select coalesce(
              json_agg(
                json_build_object('name', others.name, 'members', others.total)
                order by others.total desc, others.name
              ),
              '[]'
            )
            from (
              select min(owner_name) as name, count(*) as total
              from members where owner <> claimant.name
              group by owner
            ) as others
          ) as named
        from claimant
      `,
    }),
    Effect.orDie,
  );

  const findRenamed = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Clan,
      execute: (id) => renamedClan(id),
    }),
    Effect.orDie,
  );

  /** The owners of clans with another name, or none, who are in this one now. */
  const findOwnersWhoMoved = flow(
    SqlSchema.findAll({
      Request: Schema.String,
      Result: Schema.Struct({ id: AccountId }),
      execute: (clan) => sql`
        select accounts.id
        from accounts join clans on owner_id = accounts.id
        where lower(clan_name) = ${clan.toLowerCase()}
          and clan_rank = ${CLAN_OWNER_RANK}
          and not ${isCalled(sql, sql`clan_name`)}
      `,
    }),
    Effect.orDie,
  );

  /** Makes sure that there is a clan with this name. */
  const addClan = flow(
    SqlSchema.void({
      Request: Schema.String,
      execute: (name) => sql`
        insert into clans (name) values (${name})
        on conflict (lower(name)) where name_lost_at is null do nothing
      `,
    }),
    Effect.orDie,
  );

  /**
   * For a transaction: others that change these clans wait for the end of it.
   * The one with this name, and the one of this player or with this id. In an
   * order that two of these can't wait for each other.
   */
  const lockClans = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        name: Schema.String,
        ownerId: Schema.NullOr(AccountId),
        clanId: Schema.NullOr(Schema.Int),
      }),
      Result: Schema.Struct({ ...Clan.fields, isNamed: Schema.Boolean }),
      execute: ({ name, ownerId, clanId }) => sql`
        select ${clanColumns}, ${isCalled(sql, sql`${name}`)} as is_named
        from clans
        where ${isCalled(sql, sql`${name}`)}
          or owner_id = ${ownerId}
          or id = ${clanId}
        order by id
        for no key update
      `,
    }),
    Effect.orDie,
  );

  const findClaim = flow(
    SqlSchema.findOneOption({
      Request: Claim,
      Result: Schema.Struct({ status: ClanClaimStatus }),
      execute: ({ accountId, clanId }) => sql`
        select status from clan_claims
        where account_id = ${accountId} and clan_id = ${clanId}
      `,
    }),
    Effect.orDie,
  );

  const addClaim = flow(
    SqlSchema.void({
      Request: Claim,
      execute: (claim) => sql`insert into clan_claims ${sql.insert(claim)}`,
    }),
    Effect.orDie,
  );

  const countMembers = flow(
    SqlSchema.findOne({
      Request: Schema.String,
      Result: Schema.Struct({ total: Schema.Int }),
      execute: (clan) => sql`
        select count(*)::int as total from accounts
        where lower(clan_name) = ${clan.toLowerCase()}
      `,
    }),
    Effect.orDie,
  );

  /** Whether a clan has anything that we would lose with it. */
  const isInUse = flow(
    SqlSchema.findOne({
      Request: Schema.Int,
      Result: Schema.Struct({ isInUse: Schema.Boolean }),
      execute: (id) => sql`
        select
          owner_id is not null
          or blocked_at is not null
          or exists (select from clan_looks where clan_id = clans.id)
          or exists (select from clan_staff where clan_id = clans.id)
          or exists (
            select from clan_rosters
            where clan_id = clans.id and undone_at is null
          )
          or exists (select from clan_syncs where clan_id = clans.id)
          or exists (select from clan_name_changes where clan_id = clans.id)
          or exists (select from competitions where clan_id = clans.id)
            as is_in_use
        from clans where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  /** They give up any other clan, and their claim on this one. */
  const setOwner = flow(
    SqlSchema.void({
      Request: Schema.Struct({ ...Claim.fields, givenBy: GivenBy }),
      execute: ({ accountId, clanId, givenBy }) =>
        // Separately, as the database allows one clan for an owner at any moment.
        sql.batch([
          // Since when it was theirs stays: what we approved before isn't of them.
          sql`
            update clans
            set owner_id = null, owner_left_at = now(), given_by = null
            where owner_id = ${accountId} and id <> ${clanId}
          `,
          sql`
            update clans set
              owner_id = ${accountId},
              claimed_at = clock_timestamp(),
              given_by = ${givenBy}
            where id = ${clanId}
          `,
          sql`
            delete from clan_claims
            where account_id = ${accountId} and clan_id = ${clanId}
          `,
          // They don't need it, and would keep it when they hand the clan over.
          sql`delete from clan_staff where account_id = ${accountId}`,
        ]),
    }),
    Effect.orDie,
  );

  const giveName = ({ from, to, givenBy }: typeof Move.Encoded) => [
    sql`
      update clans set
        name = ${to.name},
        name_lost_at = null,
        given_by = ${givenBy}
      where id = ${from.id}
    `,
    sql`
      insert into clan_name_changes (clan_id, old_name, new_name)
      select ${from.id}, ${from.name}, ${to.name}
      where lower(${from.name}) <> lower(${to.name})
    `,
    // Channels follow a clan by its name. One can follow the new one too. When
    // another clan has the old name, it's that one they follow.
    ...(from.hasName
      ? [
          sql`
            insert into discord_watches (id, channel_id, target_type, target_id)
            select
              gen_random_uuid()::text, channel_id, 'clan', lower(${to.name})
            from discord_watches
            where target_type = 'clan' and lower(target_id) = lower(${from.name})
            on conflict do nothing
          `,
          sql`
            delete from discord_watches
            where target_type = 'clan' and lower(target_id) = lower(${from.name})
          `,
        ]
      : []),
  ];

  /**
   * Gives a clan the name that nothing but claims is on. Whoever was turned down
   * for either of them stays turned down.
   */
  const rename = flow(
    SqlSchema.void({
      Request: Move,
      execute: (move) => {
        const { from, to } = move;
        return sql.batch([
          sql`
            insert into clan_claims (account_id, clan_id, status, created_at)
            select account_id, ${from.id}, status, created_at
            from clan_claims
            where clan_id = ${to.id}
              and account_id is distinct from ${from.ownerId}
            on conflict (account_id, clan_id) do update set status = 'denied'
            where excluded.status = 'denied'
          `,
          sql`delete from clans where id = ${to.id}`,
          ...giveName(move),
        ]);
      },
    }),
    Effect.orDie,
  );

  /**
   * Gives a clan the name of another one, which keeps all that it has. It only
   * can't be found anymore, until it gets a name again.
   */
  const takeName = flow(
    SqlSchema.void({
      Request: Move,
      execute: (move) =>
        // Separately, as the database allows a name once at any moment.
        sql.batch([
          sql`update clans set name_lost_at = now() where id = ${move.to.id}`,
          ...giveName(move),
          sql`
            delete from clan_claims
            where clan_id = ${move.to.id} and account_id = ${move.from.ownerId}
          `,
        ]),
    }),
    Effect.orDie,
  );

  /**
   * Claims that wait for a month, on a clan that nobody else has a hand in, or
   * owned in that month. All of them, or the one of this player.
   */
  const findOld = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ accountId: Schema.NullOr(AccountId) }),
      Result: Schema.Struct({ ...Claim.fields, clanName: Schema.String }),
      execute: ({ accountId }) => sql`
        select claim.account_id, claim.clan_id, clans.name as clan_name
        from clan_claims as claim
        join clans on clans.id = claim.clan_id
        join accounts on accounts.id = claim.account_id
        where claim.status = 'pending'
          and greatest(claim.created_at, owner_left_at) < ${monthAgo}
          and (${accountId}::text is null or accounts.id = ${accountId})
          and owner_id is null
          and blocked_at is null
          and ${isCalled(sql, sql`accounts.clan_name`)}
          and clan_rank = ${CLAN_OWNER_RANK}
          and accounts.updated_at > ${monthAgo}
          and ${isNotBanned(sql)}
          and not exists (
            select from clan_claims as other
            where other.clan_id = claim.clan_id
              and other.account_id <> claim.account_id
          )
          and not exists (
            select from clan_staff
            join accounts as staff on staff.id = clan_staff.account_id
            where clan_staff.clan_id = clans.id
              and staff.id <> claim.account_id
              and ${isCalled(sql, sql`staff.clan_name`)}
              and staff.updated_at > ${monthAgo}
          )
          and not exists (
            select from clan_syncs
            where clan_id = clans.id
              and applied_at > ${monthAgo}
              and removed_staff <> '{}'
          )
        order by claim.created_at, claim.account_id
      `,
    }),
    Effect.orDie,
  );

  return {
    findEvidence,
    findRenamed,
    findOwnersWhoMoved,
    addClan,
    lockClans,
    findClaim,
    addClaim,
    countMembers,
    isInUse,
    setOwner,
    rename,
    takeName,
    findOld,
  };
});
