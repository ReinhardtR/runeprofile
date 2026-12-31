import { Array, Effect, Schema, Struct, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountChanges } from "@runeprofile/contract/admin-rpc";
import { nullIfInvalid } from "@runeprofile/database";
import { AccountId, StoredAccountType } from "@runeprofile/domain/account";
import { Activity } from "@runeprofile/domain/activity";

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const findPlayer = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Schema.Struct({
        username: Schema.String,
        accountType: StoredAccountType,
        clanName: Schema.NullOr(Schema.String),
        pendingUsername: Schema.NullOr(Schema.String),
      }),
      execute: (id) => sql`
        select username, account_type, clan_name, pending_username
        from accounts where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  /** In the order they happened. Null for one that we can't read. */
  const findActivities = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        accountId: AccountId,
        ids: Schema.Array(Schema.String),
      }),
      Result: Schema.Struct({ activity: nullIfInvalid(Activity) }),
      execute: ({ accountId, ids }) => sql`
        select json_build_object('type', type, 'data', data) as activity
        from activities
        where account_id = ${accountId} and id = any(${ids}::text[])
        order by created_at, id
      `,
    }),
    Effect.orDie,
    Effect.map(Array.map(({ activity }) => activity)),
  );

  /** The name of someone we refused before they had a profile. */
  const findRefusedName = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Schema.Struct({ username: Schema.String }),
      execute: (id) => sql`
        select username from refused_profiles where account_id = ${id}
      `,
    }),
    Effect.orDie,
  );

  /** This is no sync, so `updated_at` stays. */
  const update = flow(
    SqlSchema.void({
      Request: Schema.Struct({ id: AccountId, changes: AccountChanges }),
      execute: ({ id, changes }) =>
        Struct.keys(changes).length === 0
          ? Effect.void
          : sql`update accounts set ${sql.update(changes)} where id = ${id}`,
    }),
    Effect.orDie,
  );

  /** Once they have the name they waited for. */
  const stopWaiting = flow(
    SqlSchema.void({
      Request: AccountId,
      execute: (id) => sql`
        update accounts set pending_username = null
        where id = ${id} and lower(pending_username) = lower(username)
      `,
    }),
    Effect.orDie,
  );

  return { findPlayer, findActivities, findRefusedName, update, stopWaiting };
});
