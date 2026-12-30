import { Array, Effect, Order, RegExp, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const SHORT = 3;

/** Hides who is in the data, so a report can be shown to others. */
export const makeHide = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* SqlSchema.findAll({
    Request: Schema.Void,
    Result: Schema.Struct({ kind: Schema.String, name: Schema.String }),
    execute: () => sql`
      select 'player' as kind, username as name from accounts
      union select 'player', pending_username from accounts
        where pending_username is not null
      union select 'account', id from accounts
      union select 'clan', clan_name from accounts where clan_name <> ''
      union select 'group', group_name from accounts where group_name <> ''
    `,
  })(undefined);
  const kinds = new Map(
    rows.map(({ kind, name }) => [name.toLowerCase(), kind]),
  );
  // Longest first, or half of a name would be left.
  const names = Array.sortWith(
    [...kinds.keys()].filter((name) => name.length >= SHORT),
    (name) => -name.length,
    Order.Number,
  );
  const known = new globalThis.RegExp(
    `(?<![\\p{L}\\d])(${names.map(RegExp.escape).join("|")})(?![\\p{L}\\d])`,
    "giu",
  );
  return (text: string) =>
    text
      .replaceAll(/(%20|\+)(?=\w)/g, " ")
      .replaceAll(known, (name) => `<${kinds.get(name.toLowerCase())}>`);
});
