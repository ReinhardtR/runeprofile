import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Timestamp, nullIfInvalid } from "@runeprofile/database";
import { AccountId, StoredAccountType } from "@runeprofile/domain/account";
import { Activity, ActivityType } from "@runeprofile/domain/activity";
import { PerksOfSupport } from "@runeprofile/domain/perks";

import { support } from "../supporters/supporters-sql.ts";
import { FeedRequest } from "./feed.ts";

/** Whose activities. Capitals don't matter in a name. */
export const Whose = Schema.TaggedUnion({
  Account: { id: Schema.String },
  Username: { username: Schema.String },
  Group: { name: Schema.String },
});
export type Whose = typeof Whose.Type;

const FeedRow = Schema.Struct({
  id: Schema.String,
  createdAt: Timestamp.Timestamp,
  activity: nullIfInvalid(Activity),
  account: Schema.Struct({
    username: Schema.String,
    accountType: StoredAccountType,
    perks: PerksOfSupport,
    clanName: Schema.NullOr(Schema.String),
    clanRank: Schema.NullOr(Schema.Finite),
    clanIcon: Schema.NullOr(Schema.Finite),
  }),
});
export interface FeedRow extends Schema.Schema.Type<typeof FeedRow> {}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const isAccountOf = Whose.match({
    Account: ({ id }) => sql`accounts.id = ${id}`,
    Username: ({ username }) =>
      sql`lower(username) = ${username.toLowerCase()}`,
    Group: ({ name }) => sql`lower(group_name) = ${name.toLowerCase()}`,
  });

  const find = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        ...FeedRequest.fields,
        whose: Whose,
        offset: Schema.Int,
      }),
      Result: FeedRow,
      execute: (request) => {
        const { whose, types, from, to, cursor, direction } = request;
        const order = sql.literal(direction === "next" ? "desc" : "asc");
        const after = sql.literal(direction === "next" ? "<" : ">");
        const conditions = [
          sql`account_id = accounts.id`,
          ...(types.length > 0 ? [sql.in("type", types)] : []),
          ...(from ? [sql`created_at >= ${from}::timestamp`] : []),
          ...(to ? [sql`created_at <= ${to}::timestamp`] : []),
          ...(cursor
            ? [
                sql`(created_at, id) ${after} (${cursor.at}::timestamp, ${cursor.id})`,
              ]
            : []),
        ];
        // Takes the newest of each player from the index. For all players at
        // once, Postgres would read everything they ever did.
        return sql`
          select
            recent.id,
            recent.created_at,
            json_build_object('type', type, 'data', data) as activity,
            json_build_object(
              'username', username,
              'accountType', account_type,
              'perks', ${support(sql)},
              'clanName', clan_name,
              'clanRank', clan_rank,
              'clanIcon', clan_icon
            ) as account
          from accounts
          cross join lateral (
            select id, type, data, created_at from activities
            where ${sql.and(conditions)}
            order by created_at ${order}, id ${order}
            limit ${request.offset + request.limit}
          ) recent
          where ${isAccountOf(whose)}
          order by recent.created_at ${order}, recent.id ${order}
          limit ${request.limit} offset ${request.offset}
        `;
      },
    }),
    Effect.orDie,
  );

  const count = flow(
    SqlSchema.findOne({
      Request: Whose,
      Result: Schema.Struct({ total: Schema.Finite }),
      execute: (whose) => sql`
        select count(*)::int as total
        from activities join accounts on accounts.id = account_id
        where ${isAccountOf(whose)}
      `,
    }),
    Effect.orDie,
  );

  const exist = flow(
    SqlSchema.findOne({
      Request: Whose,
      Result: Schema.Struct({ exist: Schema.Boolean }),
      execute: (whose) => sql`
        select exists (select from accounts where ${isAccountOf(whose)}) as exist
      `,
    }),
    Effect.orDie,
  );

  const haveAny = flow(
    SqlSchema.findOne({
      Request: Schema.Array(Schema.String),
      Result: Schema.Struct({ found: Schema.Boolean }),
      execute: (ids) => sql`
        select exists (
          select from activities where id = any(${ids}::text[])
        ) as found
      `,
    }),
    Effect.orDie,
  );

  /**
   * Also for their clan. The time isn't that of the transaction, which has more
   * than one of these when a sync brings levels and then kills: what comes
   * later is newer.
   */
  const insert = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        clanName: Schema.NullOr(Schema.String),
        /** Null for now. */
        at: Schema.NullOr(Schema.String),
        ids: Schema.Array(Schema.String),
        types: Schema.Array(ActivityType),
        data: Schema.Array(Schema.fromJsonString(Schema.Unknown)),
      }),
      execute: ({ accountId, clanName, at, ids, types, data }) => sql`
        with added as (
          insert into activities (id, account_id, type, data, created_at)
          select
            id,
            ${accountId},
            type,
            data::json,
            coalesce(${at}::timestamp, statement_timestamp())
          from unnest(${ids}::text[], ${types}::text[], ${data}::text[])
            as activity(id, type, data)
          returning id, type, created_at
        )
        insert into clan_activities
          (activity_id, clan_name, activity_type, created_at)
        select id, ${clanName}, type, created_at from added
        where ${clanName}::text is not null
      `,
    }),
    Effect.orDie,
  );

  /** Clans lose it too. */
  const remove = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({ id: Schema.String, accountId: AccountId }),
      Result: Schema.Struct({ id: Schema.String }),
      execute: ({ id, accountId }) => sql`
        delete from activities where id = ${id} and account_id = ${accountId}
        returning id
      `,
    }),
    Effect.orDie,
  );

  return { find, count, exist, haveAny, insert, remove };
});
