import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";
import { ActivityType } from "@runeprofile/domain/activity";

import { SavedActivity } from "../activities/activities-api.ts";
import { DuplicatesAccount } from "./duplicates-api.ts";

const Types = Schema.Array(ActivityType);

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const find = flow(
    SqlSchema.findAll({
      Request: Types,
      Result: DuplicatesAccount,
      execute: (types) => sql`
        select id, username from accounts
        where id in (
          select account_id from activities
          where type = any(${types}::text[])
          group by account_id, type, data::jsonb
          having count(*) > 1
        )
        order by username
        limit 100
      `,
    }),
    Effect.orDie,
  );

  const list = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ accountId: AccountId, types: Types }),
      Result: SavedActivity,
      execute: ({ accountId, types }) => sql`
        select id, type, data, created_at from activities
        where account_id = ${accountId}
          and (type = any(${types}::text[]) or type = 'maxed')
        order by created_at desc, id desc
      `,
    }),
    Effect.orDie,
  );

  return { find, list };
});
