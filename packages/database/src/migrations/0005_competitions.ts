import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`SET LOCAL lock_timeout = '2s'`;

  yield* sql`
    CREATE TABLE competitions (
      id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
      clan_id integer NOT NULL REFERENCES clans(id) ON DELETE cascade,
      title text NOT NULL,
      metrics smallint[] NOT NULL,
      starts_at timestamp NOT NULL,
      ends_at timestamp NOT NULL,
      stage text DEFAULT 'planned' NOT NULL,
      roster_at timestamp,
      settled_at timestamp,
      created_by text REFERENCES accounts(id) ON DELETE set null,
      created_at timestamp DEFAULT now() NOT NULL,
      CHECK (ends_at > starts_at)
    )
  `;
  yield* sql`CREATE INDEX competitions_clan_id_index ON competitions USING btree (clan_id, starts_at)`;
  yield* sql`CREATE INDEX competitions_created_by_index ON competitions USING btree (created_by)`;
  yield* sql`CREATE INDEX competitions_open_index ON competitions USING btree (starts_at) WHERE settled_at is null`;

  // By name: also people without a profile, who have no account.
  yield* sql`
    CREATE TABLE competition_players (
      competition_id integer NOT NULL REFERENCES competitions(id) ON DELETE cascade,
      name_key text NOT NULL,
      username text NOT NULL,
      account_id text REFERENCES accounts(id) ON DELETE set null,
      is_linked_by_name boolean DEFAULT false NOT NULL,
      is_excluded boolean DEFAULT false NOT NULL,
      counts_from timestamp NOT NULL,
      start_totals integer[] NOT NULL,
      start_at timestamp,
      start_source text,
      totals integer[] NOT NULL,
      totals_at timestamp,
      totals_source text,
      confirmed_at timestamp,
      next_check_at timestamp,
      misses smallint DEFAULT 0 NOT NULL,
      PRIMARY KEY (competition_id, name_key)
    )
  `;
  // A sync looks for its player in both, and mostly finds nobody.
  yield* sql`CREATE INDEX competition_players_account_id_index ON competition_players USING btree (account_id) WHERE account_id is not null`;
  yield* sql`CREATE INDEX competition_players_name_key_index ON competition_players USING btree (name_key) WHERE account_id is null`;
  yield* sql`CREATE INDEX competition_players_next_check_at_index ON competition_players USING btree (next_check_at, competition_id, name_key) WHERE next_check_at is not null`;
});
