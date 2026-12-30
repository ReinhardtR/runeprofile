import type { Cause, Effect, Schema } from "effect";
import type { SqlClient, SqlError } from "effect/sql";

import type { Twin } from "./Twin.ts";

/**
 * Part of the API, as what can happen there. Each scenario starts with fresh
 * data, and `SqlClient` finds players for it.
 */
export interface Area {
  readonly [scenario: string]: Effect.Effect<
    void,
    SqlError.SqlError | Schema.SchemaError | Cause.NoSuchElementError,
    Twin | SqlClient.SqlClient
  >;
}
