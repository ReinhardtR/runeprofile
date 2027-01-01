import { Effect, Schema, Struct, flow } from "effect";
import { SqlClient, SqlSchema, type Statement } from "effect/sql";

import { CLAN_OWNER_RANK } from "@runeprofile/domain/clan";

import { BlockedClan, Candidate, ClanRun } from "./clan-owners-api.ts";

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** Someone in `table`, which has a clan next to it. */
  const isGameOwner = (table: string, clanName: Statement.Fragment) => sql`(
    ${sql(table)}.clan_rank = ${CLAN_OWNER_RANK}
    and lower(${sql(table)}.clan_name) = lower(${clanName})
    and not exists (
      select from bans where bans.account_id = ${sql(table)}.id
    )
  ) is true`;

  const player = (table: string) => sql`
    'accountId', ${sql(table)}.id,
    'username', ${sql(table)}.username,
    'bannedName', (
      select bans.username from bans where bans.account_id = ${sql(table)}.id
    ),
    'accountType', ${sql(table)}.account_type
  `;

  const owner = sql`(
    select json_build_object(
      ${player("owner")},
      'isGameOwner', ${isGameOwner("owner", sql`clans.name`)}
    )
    from accounts as owner where owner.id = clans.owner_id
  )`;

  const memberCount = (clanName: Statement.Fragment) => sql`(
    select count(*)::int from accounts as member
    where lower(member.clan_name) = lower(${clanName})
  )`;

  /** Of accounts with the name of a clan that they claimed, or could. */
  const candidates = (pairs: Statement.Fragment) => sql`
    select
      accounts.id as account_id,
      accounts.username,
      bans.username as banned_name,
      accounts.account_type,
      accounts.updated_at,
      pairs.clan_name,
      ${isGameOwner("accounts", sql`pairs.clan_name`)} as is_game_owner,
      clans.blocked_at is not null as is_clan_blocked,
      ${memberCount(sql`pairs.clan_name`)} as member_count,
      ${owner} as owner,
      (
        select other.name from clans as other
        where other.owner_id = accounts.id and other.id is distinct from clans.id
      ) as owns,
      case when claims.status is not null then json_build_object(
        'status', claims.status,
        'createdAt', claims.created_at::text
      ) end as claim
    from (${pairs}) as pairs
    join accounts on accounts.id = pairs.account_id
    left join bans on bans.account_id = accounts.id
    left join clans on lower(clans.name) = lower(pairs.clan_name)
    left join clan_claims as claims
      on claims.clan_id = clans.id and claims.account_id = accounts.id
    where clans.owner_id is distinct from accounts.id
    order by claims.created_at, lower(accounts.username)
  `;

  const listClaims = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: Candidate,
      execute: () =>
        candidates(sql`
          select account_id, name as clan_name
          from clan_claims join clans on clans.id = clan_id
        `),
    }),
    Effect.orDie,
  );

  const listCandidates = flow(
    SqlSchema.findAll({
      Request: Schema.String,
      Result: Candidate,
      execute: (name) => {
        const isThis = (column: string) =>
          sql`lower(${sql(column)}) = ${name.toLowerCase()}`;
        return candidates(sql`
          select account_id, name as clan_name
          from clan_claims join clans on clans.id = clan_id
          where ${isThis("name")}
          union
          select
            id,
            coalesce((select name from clans where ${isThis("name")}), clan_name)
          from accounts
          where ${isThis("clan_name")} and clan_rank = ${CLAN_OWNER_RANK}
        `);
      },
    }),
    Effect.orDie,
  );

  const listBlocked = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: BlockedClan,
      execute: () => sql`
        select
          id as clan_id,
          name,
          blocked_at,
          ${memberCount(sql`name`)} as member_count
        from clans where blocked_at is not null
        order by blocked_at desc
      `,
    }),
    Effect.orDie,
  );

  const find = flow(
    SqlSchema.findOne({
      Request: Schema.String,
      Result: Schema.Struct(Struct.omit(ClanRun.fields, ["candidates"])),
      execute: (name) => sql`
        select
          clans.id as clan_id,
          coalesce(
            clans.name,
            (
              select min(clan_name) from accounts
              where lower(clan_name) = ${name.toLowerCase()}
            ),
            asked.name
          ) as name,
          ${owner} as owner,
          claimed_at,
          coalesce(
            (
              select json_agg(
                json_build_object(${player("staff")}) order by staff.username
              )
              from clan_staff join accounts as staff on staff.id = account_id
              where clan_id = clans.id
            ),
            '[]'
          ) as staff,
          blocked_at,
          taken_at as listed_at
        from (select ${name}::text as name) as asked
        left join clans on lower(clans.name) = lower(asked.name)
        left join clan_rosters on clan_rosters.clan_id = clans.id
      `,
    }),
    Effect.orDie,
  );

  return { listClaims, listCandidates, listBlocked, find };
});
