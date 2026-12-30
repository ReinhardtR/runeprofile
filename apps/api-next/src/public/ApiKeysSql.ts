import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

export const ApiKey = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  tier: Schema.String,
});
export interface ApiKey extends Schema.Schema.Type<typeof ApiKey> {}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const findActive = flow(
    SqlSchema.findOneOption({
      Request: Schema.String,
      Result: ApiKey,
      execute: (hash) => sql`
        select id, name, tier from api_keys
        where key_hash = ${hash} and active
      `,
    }),
    Effect.orDie,
  );

  return { findActive };
});
