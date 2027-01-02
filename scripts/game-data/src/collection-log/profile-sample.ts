import { Effect, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { DEFAULT_COLLECTION_LOG_QUANTITY_CAP } from "@runeprofile/runescape";

import { SourceError, asSourceError } from "../platform/source-error.ts";

const SAMPLE_ACCOUNTS = 8000;

const QUERY = `
WITH sample AS MATERIALIZED (
  SELECT id FROM accounts TABLESAMPLE SYSTEM (10) LIMIT ${SAMPLE_ACCOUNTS}
)
SELECT
  i.id AS item,
  count(*) AS holders,
  max(i.quantity) AS max_quantity,
  count(*) FILTER (WHERE i.quantity > ${DEFAULT_COLLECTION_LOG_QUANTITY_CAP}) AS above_default_cap
FROM sample s
JOIN player_items p ON p.account_id = s.id
CROSS JOIN LATERAL unnest(p.ids, p.quantities) AS i(id, quantity)
GROUP BY i.id
`;

/** Large numbers come as text. */
const Count = Schema.Union([Schema.Int, Schema.FiniteFromString]);

const Answer = Schema.Struct({
  status: Schema.Literal("ok"),
  // The default role, which can never write.
  role: Schema.Literal("reader"),
  rows: Schema.Array(
    Schema.Struct({
      item: Count,
      holders: Count,
      max_quantity: Count,
      above_default_cap: Count,
    }),
  ),
});

const readAnswer = Schema.decodeEffect(Schema.fromJsonString(Answer));

const askPscale = Effect.gen(function* () {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const pscale = yield* spawner.spawn(
    ChildProcess.make(
      "pscale",
      [
        "sql",
        "profiles",
        "main",
        "--org",
        "runeprofile",
        "--format",
        "json",
        "--query",
        QUERY,
      ],
      { stdin: "ignore", stderr: "inherit" },
    ),
  );
  return yield* Effect.all(
    {
      output: Stream.mkString(Stream.decodeText(pscale.stdout)),
      exitCode: pscale.exitCode,
    },
    { concurrency: "unbounded" },
  );
}).pipe(Effect.scoped, asSourceError("PlanetScale"));

/** How many of each item players have, from a sample of stored profiles. */
export const sampleProfiles = Effect.gen(function* () {
  const { output, exitCode } = yield* askPscale;
  const refuse = (problem: string) =>
    new SourceError({
      source: "PlanetScale",
      problem: `${problem}. It said: ${output.slice(0, 500)}`,
    });
  if (exitCode !== 0) return yield* refuse(`exit code ${exitCode}`);
  const { rows } = yield* readAnswer(output).pipe(
    Effect.mapError(({ message }) => refuse(message)),
  );
  return rows;
});
