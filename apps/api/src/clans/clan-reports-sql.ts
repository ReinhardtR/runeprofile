import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** A detail that is missing doesn't undo what we knew. None without news. */
  const save = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({
        accountId: AccountId,
        clanName: Schema.String,
        joinedOn: Schema.NullOr(Schema.String),
        ownerName: Schema.NullOr(Schema.String),
      }),
      Result: Schema.Struct({ clanName: Schema.String }),
      execute: (report) => sql`
        insert into clan_reports as known ${sql.insert(report)}
        on conflict (account_id, clan_name) do update set
          joined_on = coalesce(excluded.joined_on, known.joined_on),
          owner_name = coalesce(excluded.owner_name, known.owner_name),
          reported_at = excluded.reported_at
        where (
            coalesce(excluded.joined_on, known.joined_on),
            coalesce(excluded.owner_name, known.owner_name)
          ) is distinct from (known.joined_on, known.owner_name)
          or known.reported_at < now() - interval '1 day'
        returning clan_name
      `,
    }),
    Effect.orDie,
  );

  const forget = flow(
    SqlSchema.void({
      Request: AccountId,
      execute: (id) => sql`delete from clan_reports where account_id = ${id}`,
    }),
    Effect.orDie,
  );

  return { save, forget };
});
