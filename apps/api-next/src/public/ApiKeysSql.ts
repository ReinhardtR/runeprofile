import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { orDie } from "@runeprofile/database";

export const ApiKey = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  tier: Schema.String,
});
export interface ApiKey extends Schema.Schema.Type<typeof ApiKey> {}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const findActive = orDie(
    SqlSchema.findOneOption({
      Request: Schema.String,
      Result: ApiKey,
      execute: (hash) => sql`
        select id, name, tier from api_keys
        where key_hash = ${hash} and active
      `,
    }),
  );

  return { findActive };
});
