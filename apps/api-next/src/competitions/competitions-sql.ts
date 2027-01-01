import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Direction } from "@runeprofile/contract/paging";

import { CompetitionCursor } from "../paging/cursor.ts";
import { Millis } from "./millis.ts";

export const SavedCompetition = Schema.Struct({
  id: Schema.Int,
  clanId: Schema.Int,
  clanName: Schema.String,
  title: Schema.String,
  metrics: Schema.Array(Schema.Finite),
  startsAt: Millis,
  endsAt: Millis,
  settledAt: Schema.NullOr(Millis),
});
export interface SavedCompetition extends Schema.Schema.Type<
  typeof SavedCompetition
> {}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** Not those of a clan that we blocked, or whose name another one has. */
  const competitions = sql`(
    select
      competitions.id,
      clan_id,
      clans.name as clan_name,
      title,
      metrics,
      starts_at,
      ends_at,
      settled_at
    from competitions join clans on clans.id = clan_id
    where blocked_at is null and name_lost_at is null
  ) competitions`;

  const forwards = { order: sql.literal("desc"), after: sql.literal("<") };
  const backwards = { order: sql.literal("asc"), after: sql.literal(">") };

  const isOver = (now: number) => sql`
    ends_at <= to_timestamp(${now}::float8 / 1000) at time zone 'utc'
  `;

  const findOpen = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ clan: Schema.String, now: Schema.Int }),
      Result: SavedCompetition,
      execute: ({ clan, now }) => sql`
        select * from ${competitions}
        where lower(clan_name) = ${clan.toLowerCase()} and not ${isOver(now)}
        order by starts_at, id
      `,
    }),
    Effect.orDie,
  );

  const findEnded = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        clan: Schema.String,
        now: Schema.Int,
        cursor: Schema.NullOr(Schema.toType(CompetitionCursor)),
        direction: Direction,
        limit: Schema.Int,
      }),
      Result: SavedCompetition,
      execute: ({ clan, now, cursor, direction, limit }) => {
        const { order, after } = direction === "next" ? forwards : backwards;
        const isAfterCursor = cursor
          ? sql`(ends_at, id) ${after} (
              to_timestamp(${cursor.endsAt}::float8 / 1000) at time zone 'utc',
              ${cursor.id}
            )`
          : sql`true`;
        return sql`
          select * from ${competitions}
          where lower(clan_name) = ${clan.toLowerCase()}
            and ${isOver(now)}
            and ${isAfterCursor}
          order by ends_at ${order}, id ${order}
          limit ${limit}
        `;
      },
    }),
    Effect.orDie,
  );

  const find = flow(
    SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: SavedCompetition,
      execute: (id) => sql`select * from ${competitions} where id = ${id}`,
    }),
    Effect.orDie,
  );

  return { findOpen, findEnded, find };
});
