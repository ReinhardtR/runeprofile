import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";

import { SavedActivity } from "../activities/activities-api.ts";
import { DuplicatesAccount, RECENT_DAYS } from "./duplicates-api.ts";

export const PLAYERS_PER_STEP = 500;

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const isRecent = (time: string) =>
    sql`${sql(time)} > now() - make_interval(days => ${RECENT_DAYS})`;

  /** What they did lately was saved when they synced lately. */
  const listNext = flow(
    SqlSchema.findAll({
      Request: Schema.NullOr(AccountId),
      Result: Schema.Struct({ id: AccountId, isRecent: Schema.Boolean }),
      execute: (after) => sql`
        select id, ${isRecent("updated_at")} as is_recent from accounts
        where id > ${after ?? ""}
        order by id
        limit ${PLAYERS_PER_STEP}
      `,
    }),
    Effect.orDie,
  );

  const findAmong = flow(
    SqlSchema.findAll({
      Request: Schema.Array(AccountId),
      Result: DuplicatesAccount,
      execute: (accountIds) => sql`
        select
          accounts.id as account_id, accounts.username, account_type,
          bans.username as banned_name,
          json_agg(
            json_build_object(
              'id', activity.id, 'type', type, 'data', data::json
            )
            order by activity.created_at, activity.id
          ) as extra,
          max(activity.created_at) as latest_at
        from accounts
        left join bans on bans.account_id = accounts.id
        cross join lateral (
          select id, type, data, created_at, row_number() over (
            partition by type, data::jsonb
            order by created_at, id collate "C"
          ) as place
          from activities
          where account_id = accounts.id
            and type <> 'valuable_drop'
            and ${isRecent("created_at")}
        ) as activity
        where accounts.id = any(${accountIds}::text[]) and place > 1
        group by accounts.id, bans.username
        order by accounts.id
      `,
    }),
    Effect.orDie,
  );

  /** Counting them reads all of them. */
  const estimate = flow(
    SqlSchema.findOne({
      Request: Schema.Void,
      Result: Schema.Struct({ total: Schema.Finite }),
      execute: () => sql`
        select greatest(reltuples, 0)::int as total from pg_class
        where oid = 'accounts'::regclass
      `,
    }),
    Effect.orDie,
  );

  const list = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ accountId: AccountId }),
      Result: SavedActivity,
      execute: ({ accountId }) => sql`
        select id, type, data, created_at
        from (
          select *, count(*) over (partition by type, data::jsonb) as times
          from activities
          where account_id = ${accountId} and type <> 'valuable_drop'
        ) as activity
        where times > 1
          or type = 'maxed'
          or (type = 'level_up' and data->>'level' = '99')
        order by created_at desc, id desc
      `,
    }),
    Effect.orDie,
  );

  return { listNext, findAmong, estimate, list };
});
