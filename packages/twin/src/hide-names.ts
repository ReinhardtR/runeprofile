import { Array, Effect, Order, RegExp, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

const SHORT = 3;

/** Hides who is in the data, so a report can be shown to others. */
export const makeHideNames = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* SqlSchema.findAll({
    Request: Schema.Void,
    Result: Schema.Struct({
      kind: Schema.String,
      name: Schema.NullOr(Schema.String),
    }),
    execute: () => sql`
      select 'player' as kind, username as name from accounts
      union select 'player', pending_username from accounts
      union select 'player', reported_name from accounts
      union select 'player', username from bans
      union select 'player', username from refused_profiles
      union select 'player', old_name from name_changes
      union select 'player', new_name from name_changes
      union select 'player', owner_name from clan_reports
      union select 'account', id from accounts
      union select 'account', account_id from bans
      union select 'account', account_id from refused_profiles
      union select 'clan', clan_name from accounts
      union select 'clan', clan_name from clan_reports
      union select 'group', group_name from accounts
      union select 'channel', channel_id from discord_watches
      union select 'channel', channel_id from discord_channel_settings
      union select 'Discord user', id from discord_users
      union select 'player', rsn from discord_users
      union select 'patron', patreon_user_id from supporters
    `,
  })(undefined);
  const kinds = new Map(
    rows.flatMap(({ kind, name }) =>
      name === null
        ? []
        : [name, encodeURIComponent(name), name.replaceAll(" ", "+")].map(
            (written) => [written.toLowerCase(), kind] as const,
          ),
    ),
  );
  // Longest first, or half of a name would be left.
  const names = Array.sortWith(
    [...kinds.keys()].filter((name) => name.length >= SHORT),
    (name) => -name.length,
    Order.Number,
  );
  // In a URL, a name can also come right after something like `%20`.
  const known = new globalThis.RegExp(
    `(?:(?<=%[\\da-f]{2})|(?<![\\p{L}\\d]))(${names.map(RegExp.escape).join("|")})(?![\\p{L}\\d])`,
    "giu",
  );
  return (text: string) =>
    text.replaceAll(known, (name) => `<${kinds.get(name.toLowerCase())}>`);
});
