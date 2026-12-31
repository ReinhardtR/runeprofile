import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";

import { SavedActivity } from "../activities/activities-api.ts";
import { DuplicatesAccount, RECENT_DAYS } from "./duplicates-api.ts";

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** Player by player, as only that has an index for the time. */
  const find = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ isRecent: Schema.Boolean }),
      Result: DuplicatesAccount,
      execute: ({ isRecent }) => sql`
        select
          accounts.id as account_id, accounts.username, account_type,
          bans.username as banned_name,
          sum(times - 1)::int as extra,
          max(latest) as latest_at
        from accounts
        left join bans on bans.account_id = accounts.id
        cross join lateral (
          select count(*) as times, max(created_at) as latest from activities
          where account_id = accounts.id
            and type <> 'valuable_drop'
            and created_at > case
              when ${isRecent} then now() - make_interval(days => ${RECENT_DAYS})
              else '-infinity'
            end
          group by type, data::jsonb
          having count(*) > 1
        ) as same
        group by accounts.id, bans.username
        order by extra desc, accounts.username
        limit 100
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

  return { find, list };
});
