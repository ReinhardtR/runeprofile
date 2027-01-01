import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema, type Statement } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";
import { CLAN_OWNER_RANK, ClanClaimStatus } from "@runeprofile/domain/clan";
import { ClaimEvidence } from "@runeprofile/domain/clan-claims";

import { isNotBanned } from "../bans/bans-sql.ts";

const Clan = Schema.Struct({
  id: Schema.Int,
  name: Schema.String,
  ownerId: Schema.NullOr(AccountId),
});
export interface Clan extends Schema.Schema.Type<typeof Clan> {}

const RenamedClan = Schema.Struct({ id: Schema.Int, name: Schema.String });
export interface RenamedClan extends Schema.Schema.Type<typeof RenamedClan> {}

const Claim = Schema.Struct({ accountId: AccountId, clanId: Schema.Int });

/** `nameKey` of the domain, in a query. */
export const nameKey = (sql: SqlClient.SqlClient, name: Statement.Fragment) =>
  sql`lower(trim(translate(${name}, ${"_-\u00a0"}, '   ')))`;

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const monthAgo = sql`(now() - interval '30 days')`;

  /**
   * The clan that this player claimed, when it has another name now: they still
   * joined it on the same day. Not when they reported the old name only on that
   * day, as they could have left it and joined another.
   */
  const renamedClan = (id: string) => sql`
    select clans.id, clans.name
    from clans
    join accounts on accounts.id = owner_id
    join clan_reports as now
      on now.account_id = accounts.id
      and lower(now.clan_name) = lower(accounts.clan_name)
    join clan_reports as before
      on before.account_id = accounts.id
      and lower(before.clan_name) = lower(clans.name)
      and before.joined_on = now.joined_on
      and before.reported_at::date > before.joined_on
    where owner_id = ${id}
      and lower(clans.name) <> lower(accounts.clan_name)
    limit 1
  `;

  const findEvidence = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: ClaimEvidence,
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
          -- Who is still in the one it was can know that it isn't the same.
          select lower(renamed.name), false from (${renamedClan(id)}) as renamed
        ), people as (
          select accounts.id, clan, is_new as is_member
          from names join accounts on lower(accounts.clan_name) = clan
          union
          -- Taken off by a list, maybe of the one who wants the clan.
          select accounts.id, clan, false
          from names
          join clan_reports on lower(clan_reports.clan_name) = clan
          join accounts
            on accounts.id = account_id and accounts.clan_name is null
          where not exists (
            select from clan_reports as later
            where later.account_id = accounts.id
              and later.reported_at > clan_reports.reported_at
          )
        ), members as (
          select
            accounts.username,
            is_member,
            clan_rank = ${CLAN_OWNER_RANK} as is_owner,
            accounts.created_at < ${monthAgo} as is_known,
            (
              select ${nameKey(sql, sql`owner_name`)} from clan_reports
              where account_id = accounts.id
                and lower(clan_reports.clan_name) = clan
                and reported_at > ${monthAgo}
              order by reported_at desc
              limit 1
            ) as owner
          from people join accounts using (id)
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
          array(
            select username from members where is_owner order by lower(username)
          ) as other_owners
        from claimant
      `,
    }),
    Effect.orDie,
  );

  const findRenamed = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: RenamedClan,
      execute: (id) => renamedClan(id),
    }),
    Effect.orDie,
  );

  /** The owner of a clan with another name, who is in this one now. */
  const findOwnerWhoMoved = flow(
    SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Schema.Struct({ id: AccountId }),
      execute: (clan) => sql`
        select accounts.id
        from accounts join clans on owner_id = accounts.id
        where lower(clan_name) = ${clan.toLowerCase()}
          and clan_rank = ${CLAN_OWNER_RANK}
          and lower(clans.name) <> lower(clan_name)
        limit 1
      `,
    }),
    Effect.orDie,
  );

  /**
   * For a transaction: others that change this clan wait for the end of it.
   * Makes sure that there is one.
   */
  const lockClan = flow(
    SqlSchema.findOne({
      Request: Schema.String,
      Result: Clan,
      execute: (name) => sql`
        insert into clans (name) values (${name})
        on conflict (lower(name)) do update set name = clans.name
        returning id, name, owner_id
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
          or exists (select from clan_rosters where clan_id = clans.id)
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
      Request: Claim,
      execute: ({ accountId, clanId }) =>
        // Separately, as the database allows one clan for an owner at any moment.
        sql.batch([
          sql`
            update clans set owner_id = null, claimed_at = null
            where owner_id = ${accountId} and id <> ${clanId}
          `,
          sql`
            update clans set owner_id = ${accountId}, claimed_at = now()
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

  /**
   * Gives a clan the name of another one, which goes away. Whoever was turned
   * down for either of them stays turned down.
   */
  const rename = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        from: RenamedClan,
        to: RenamedClan,
        ownerId: AccountId,
      }),
      execute: ({ from, to, ownerId }) =>
        sql.batch([
          sql`
            insert into clan_claims (account_id, clan_id, status, created_at)
            select account_id, ${from.id}, status, created_at
            from clan_claims
            where clan_id = ${to.id} and account_id <> ${ownerId}
            on conflict (account_id, clan_id) do update set status = 'denied'
            where excluded.status = 'denied'
          `,
          sql`delete from clans where id = ${to.id}`,
          sql`update clans set name = ${to.name} where id = ${from.id}`,
          sql`
            insert into clan_name_changes (clan_id, old_name, new_name)
            values (${from.id}, ${from.name}, ${to.name})
          `,
          // Channels follow a clan by its name. One can follow the new one too.
          sql`
            insert into discord_watches (id, channel_id, target_type, target_id)
            select
              gen_random_uuid()::text, channel_id, 'clan', ${to.name.toLowerCase()}
            from discord_watches
            where target_type = 'clan'
              and lower(target_id) = ${from.name.toLowerCase()}
            on conflict do nothing
          `,
          sql`
            delete from discord_watches
            where target_type = 'clan'
              and lower(target_id) = ${from.name.toLowerCase()}
          `,
        ]),
    }),
    Effect.orDie,
  );

  return {
    findEvidence,
    findRenamed,
    findOwnerWhoMoved,
    lockClan,
    findClaim,
    addClaim,
    countMembers,
    isInUse,
    setOwner,
    rename,
  };
});
