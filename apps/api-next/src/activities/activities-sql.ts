import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";
import { ActivityType } from "@runeprofile/domain/activity";

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const insert = flow(
    SqlSchema.void({
      Request: Schema.NonEmptyArray(
        Schema.Struct({
          id: Schema.String,
          accountId: AccountId,
          type: ActivityType,
          data: Schema.fromJsonString(Schema.Unknown),
        }),
      ),
      execute: (activities) =>
        sql`insert into activities ${sql.insert(activities)}`,
    }),
    Effect.orDie,
  );

  const insertInClan = flow(
    SqlSchema.void({
      Request: Schema.NonEmptyArray(
        Schema.Struct({
          activityId: Schema.String,
          clanName: Schema.String,
          activityType: ActivityType,
        }),
      ),
      execute: (activities) =>
        sql`insert into clan_activities ${sql.insert(activities)}`,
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

  return { insert, insertInClan, remove };
});
