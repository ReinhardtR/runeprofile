import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";
import { Activity } from "@runeprofile/domain/activity";

import {
  ACTIVITIES_PER_PAGE,
  ActivityUpdate,
  SavedActivity,
} from "./activities-api.ts";

const Change = Schema.Struct({
  ...ActivityUpdate.fields,
  activity: Activity.pipe(Schema.toType),
});

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const list = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        accountId: AccountId,
        page: Schema.Int,
        type: Schema.NullOr(Schema.String),
      }),
      Result: SavedActivity,
      execute: ({ accountId, page, type }) => sql`
        select id, type, data, created_at from activities
        where account_id = ${accountId}
          and (${type}::text is null or type = ${type}::text)
        order by created_at desc, id desc
        limit ${ACTIVITIES_PER_PAGE}
        offset ${(page - 1) * ACTIVITIES_PER_PAGE}
      `,
    }),
    Effect.orDie,
  );

  const countByType = flow(
    SqlSchema.findAll({
      Request: AccountId,
      Result: Schema.Struct({ type: Schema.String, count: Schema.Finite }),
      execute: (accountId) => sql`
        select type, count(*)::int as count from activities
        where account_id = ${accountId}
        group by type
        order by count desc, type
      `,
    }),
    Effect.orDie,
  );

  const findClan = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Schema.Struct({ clanName: Schema.NullOr(Schema.String) }),
      execute: (id) => sql`
        select nullif(lower(clan_name), '') as clan_name from accounts
        where id = ${id}
        for key share
      `,
    }),
    Effect.orDie,
  );

  const create = flow(
    SqlSchema.findOneOption({
      Request: Change,
      Result: Schema.Struct({ id: Schema.String }),
      execute: ({ accountId, id, activity: { type, data }, createdAt }) => sql`
        insert into activities (id, account_id, type, data, created_at)
        values (
          ${id}, ${accountId}, ${type}, ${JSON.stringify(data)}::json, ${createdAt}
        )
        on conflict (id) do nothing
        returning id
      `,
    }),
    Effect.orDie,
  );

  /** For the feed of the clan, that keeps what they did after they leave. */
  const addToClan = flow(
    SqlSchema.void({
      Request: Schema.Struct({ id: Schema.String, clanName: Schema.String }),
      execute: ({ id, clanName }) => sql`
        insert into clan_activities (activity_id, clan_name, activity_type, created_at)
        select id, ${clanName}, type, created_at from activities where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  /** The feed of the clan has the type and the time too. */
  const update = flow(
    SqlSchema.findOneOption({
      Request: Change,
      Result: Schema.Struct({ id: Schema.String }),
      execute: ({ accountId, id, activity: { type, data }, createdAt }) => sql`
        with changed as (
          update activities set
            type = ${type},
            data = ${JSON.stringify(data)}::json,
            created_at = ${createdAt}
          where id = ${id} and account_id = ${accountId}
          returning id, type, created_at
        ), in_clan as (
          update clan_activities set
            activity_type = changed.type,
            created_at = changed.created_at
          from changed
          where activity_id = changed.id
        )
        select id from changed
      `,
    }),
    Effect.orDie,
  );

  const remove = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        accountId: AccountId,
        activityIds: Schema.Array(Schema.String),
      }),
      Result: Schema.Struct({ id: Schema.String }),
      execute: ({ accountId, activityIds }) => sql`
        delete from activities
        where account_id = ${accountId} and id = any(${activityIds}::text[])
        returning id
      `,
    }),
    Effect.orDie,
  );

  return { list, countByType, findClan, create, addToClan, update, remove };
});
