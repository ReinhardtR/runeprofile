import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { ApiKey, NewApiKey, Tier } from "./api-keys-api.ts";

/** Whose it was, for the API to forget it. */
const Changed = Schema.Struct({ keyHash: Schema.String });

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const list = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: ApiKey,
      execute: () => sql`
        select id, name, tier, active as is_active, created_at from api_keys
        order by created_at desc, id
      `,
    }),
    Effect.orDie,
  );

  const create = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({ ...NewApiKey.fields, keyHash: Schema.String }),
      Result: Changed,
      execute: (key) => sql`
        insert into api_keys ${sql.insert(key)}
        on conflict (id) do nothing
        returning key_hash
      `,
    }),
    Effect.orDie,
  );

  const setActive = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({ id: Schema.String, isActive: Schema.Boolean }),
      Result: Changed,
      execute: ({ id, isActive }) => sql`
        update api_keys set active = ${isActive} where id = ${id}
        returning key_hash
      `,
    }),
    Effect.orDie,
  );

  const setTier = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({ id: Schema.String, tier: Tier }),
      Result: Changed,
      execute: ({ id, tier }) => sql`
        update api_keys set tier = ${tier} where id = ${id} returning key_hash
      `,
    }),
    Effect.orDie,
  );

  const remove = flow(
    SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Changed,
      execute: (id) => sql`
        delete from api_keys where id = ${id} returning key_hash
      `,
    }),
    Effect.orDie,
  );

  return { list, create, setActive, setTier, remove };
});
