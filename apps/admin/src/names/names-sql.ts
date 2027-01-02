import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId, StoredAccountType } from "@runeprofile/domain/account";

import { Holder } from "../accounts/account.ts";
import { holder } from "../accounts/accounts-sql.ts";
import { Timestamp } from "../api/timestamp.ts";

const Row = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  accountType: StoredAccountType,
  updatedAt: Timestamp,
  name: Schema.String,
  holder: Schema.NullOr(Holder),
});

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** Free names first, then those of who is gone the longest. */
  const list = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: Row,
      execute: () => sql`
        select * from (
          select
            id as account_id,
            username,
            account_type,
            updated_at,
            pending_username as name,
            ${holder(sql)} as holder
          from accounts
          where pending_username is not null
        ) as claims
        order by holder->>'updatedAt' nulls first, username
      `,
    }),
    Effect.orDie,
  );

  return { list };
});
