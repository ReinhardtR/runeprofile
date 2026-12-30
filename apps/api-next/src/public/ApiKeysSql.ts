import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { orDie } from "@runeprofile/database";

import { ApiKey } from "./ApiKeys.ts";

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
