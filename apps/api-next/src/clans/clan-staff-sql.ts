import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { ClanStaffMember } from "@runeprofile/contract/site/customize";
import { AccountId } from "@runeprofile/domain/account";

import { isNotBanned } from "../bans/bans-sql.ts";
import { isCalled } from "./clan-access-sql.ts";

const Member = Schema.Struct({ accountId: AccountId, clanId: Schema.Int });

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const findStaff = flow(
    SqlSchema.findAll({
      Request: Schema.Int,
      Result: ClanStaffMember,
      execute: (clanId) => sql`
        select
          username,
          coalesce(${isCalled(sql, sql`clan_name`)}, false) as is_in_clan
        from clan_staff
        join accounts on accounts.id = clan_staff.account_id
        join clans on clans.id = clan_id
        where clan_id = ${clanId} and ${isNotBanned(sql)}
        order by lower(username)
      `,
    }),
    Effect.orDie,
  );

  const findMember = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({ clanId: Schema.Int, username: Schema.String }),
      Result: Schema.Struct({ id: AccountId }),
      execute: ({ clanId, username }) => sql`
        select accounts.id
        from clans join accounts on ${isCalled(sql, sql`clan_name`)}
        where clans.id = ${clanId}
          and lower(username) = ${username.toLowerCase()}
          and ${isNotBanned(sql)}
      `,
    }),
    Effect.orDie,
  );

  const countOthers = flow(
    SqlSchema.findOne({
      Request: Member,
      Result: Schema.Struct({ total: Schema.Int }),
      execute: ({ accountId, clanId }) => sql`
        select count(*)::int as total
        from clan_staff join accounts on accounts.id = account_id
        where clan_id = ${clanId}
          and account_id <> ${accountId}
          and ${isNotBanned(sql)}
      `,
    }),
    Effect.orDie,
  );

  const add = flow(
    SqlSchema.void({
      Request: Member,
      execute: (member) => sql`
        insert into clan_staff ${sql.insert(member)}
        on conflict (account_id) do update set
          clan_id = excluded.clan_id,
          created_at = now()
        where clan_staff.clan_id <> excluded.clan_id
      `,
    }),
    Effect.orDie,
  );

  /** None when they weren't staff. */
  const remove = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({ clanId: Schema.Int, username: Schema.String }),
      Result: Schema.Struct({ id: AccountId }),
      execute: ({ clanId, username }) => sql`
        delete from clan_staff using accounts
        where accounts.id = account_id
          and clan_id = ${clanId}
          and lower(username) = ${username.toLowerCase()}
        returning account_id as id
      `,
    }),
    Effect.orDie,
  );

  return { findStaff, findMember, countOthers, add, remove };
});
