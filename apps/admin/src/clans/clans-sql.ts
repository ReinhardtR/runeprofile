import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { StoredAccountType } from "@runeprofile/domain/account";
import { PerksOfSupport } from "@runeprofile/domain/perks";

import { literally, support } from "../accounts/accounts-sql.ts";
import { SearchFor } from "../api/search-for.ts";
import { FoundClan, Member } from "./clans-api.ts";

const MemberRow = Schema.Struct({
  ...Member.fields,
  accountType: StoredAccountType,
  perks: PerksOfSupport,
});

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const search = flow(
    SqlSchema.findAll({
      Request: SearchFor,
      Result: FoundClan,
      execute: ({ limit, term }) => sql`
        select min(clan_name) as name, count(*)::int as member_count
        from accounts
        where lower(clan_name) like ${`%${literally(term.toLowerCase())}%`}
        group by lower(clan_name)
        order by lower(clan_name) <> ${term.toLowerCase()}, count(*) desc, name
        limit ${limit}
      `,
    }),
    Effect.orDie,
  );

  const listMembers = flow(
    SqlSchema.findAll({
      Request: Schema.String,
      Result: MemberRow,
      execute: (name) => sql`
        select
          username, account_type, clan_rank, clan_icon, clan_title, updated_at,
          ${support(sql)} as perks
        from accounts
        where lower(clan_name) = ${name.toLowerCase()}
        order by clan_rank desc nulls last, lower(username)
      `,
    }),
    Effect.orDie,
  );

  return { search, listMembers };
});
