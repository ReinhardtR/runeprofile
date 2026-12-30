import { Schema } from "effect";
import type { SqlClient } from "effect/sql";

import { PlayerClan } from "@runeprofile/contract/site/Profiles";

export const SavedClan = Schema.NullOr(PlayerClan);

/** Someone's clan, in a query on `accounts`. Null until we know all of it. */
export const savedClan = (sql: SqlClient.SqlClient) => sql`case
  when clan_name <> '' and clan_title <> ''
    and clan_rank is not null and clan_icon is not null
  then json_build_object(
    'name', clan_name, 'rank', clan_rank, 'icon', clan_icon, 'title', clan_title
  )
end`;

export const SavedItems = Schema.Struct({
  ids: Schema.Array(Schema.Finite),
  quantities: Schema.Array(Schema.Finite),
  /** Like `2026-01-15T12:00:00.123456`. */
  loggedAt: Schema.Array(Schema.String),
});
export interface SavedItems extends Schema.Schema.Type<typeof SavedItems> {}

/** Someone's collection log, in a query on `accounts`. */
export const savedItems = (sql: SqlClient.SqlClient) => sql`coalesce(
  (
    select json_build_object(
      'ids', ids, 'quantities', quantities, 'loggedAt', logged_at
    )
    from player_items where account_id = accounts.id
  ),
  '{"ids":[],"quantities":[],"loggedAt":[]}'
)`;
