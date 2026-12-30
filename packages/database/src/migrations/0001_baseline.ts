import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`
    CREATE TABLE accounts (
      id text PRIMARY KEY NOT NULL,
      username text NOT NULL,
      pending_username text,
      reported_name text,
      account_type integer NOT NULL,
      clan_name text,
      clan_rank integer,
      clan_icon integer,
      clan_title text,
      group_name text,
      gim_group_size smallint,
      default_clog_page text,
      force_resync boolean DEFAULT false NOT NULL,
      force_resync_items boolean DEFAULT false NOT NULL,
      totals_day date,
      updated_at timestamp DEFAULT now() NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE activities (
      id text PRIMARY KEY NOT NULL,
      account_id text NOT NULL,
      type text NOT NULL,
      data json NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE api_keys (
      id text PRIMARY KEY NOT NULL,
      key_hash text NOT NULL,
      name text NOT NULL,
      tier text DEFAULT 'standard' NOT NULL,
      active boolean DEFAULT true NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE bans (
      account_id text PRIMARY KEY NOT NULL,
      username text NOT NULL,
      reason text NOT NULL,
      note text,
      is_automatic boolean DEFAULT false NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE boss_records (
      account_id text PRIMARY KEY NOT NULL,
      kill_counts jsonb NOT NULL,
      personal_bests jsonb NOT NULL,
      highest_kill_counts jsonb,
      updated_at timestamp DEFAULT now() NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE clan_activities (
      activity_id text PRIMARY KEY NOT NULL,
      clan_name text NOT NULL,
      activity_type text NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE clan_pages (
      account_id text PRIMARY KEY NOT NULL,
      clan_name text NOT NULL,
      status text DEFAULT 'pending' NOT NULL,
      logo text,
      banner text,
      links jsonb DEFAULT '{}'::jsonb NOT NULL,
      updated_at timestamp DEFAULT now() NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE clan_reports (
      account_id text NOT NULL,
      clan_name text NOT NULL,
      joined_on date,
      owner_name text,
      first_reported_at timestamp DEFAULT now() NOT NULL,
      reported_at timestamp DEFAULT now() NOT NULL,
      CONSTRAINT clan_reports_account_id_clan_name_pk PRIMARY KEY(account_id,clan_name)
    )
  `;

  yield* sql`
    CREATE TABLE combat_achievement_tiers (
      account_id text NOT NULL,
      id integer NOT NULL,
      completed_count integer NOT NULL,
      CONSTRAINT combat_achievement_tiers_account_id_id_pk PRIMARY KEY(account_id,id)
    )
  `;

  yield* sql`
    CREATE TABLE combat_achievement_varps (
      account_id text PRIMARY KEY NOT NULL,
      varps jsonb NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE discord_channel_settings (
      channel_id text PRIMARY KEY NOT NULL,
      settings jsonb NOT NULL,
      updated_at timestamp DEFAULT now() NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE discord_users (
      id text PRIMARY KEY NOT NULL,
      account_id text,
      rsn text,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE discord_watches (
      id text PRIMARY KEY NOT NULL,
      channel_id text NOT NULL,
      target_type text NOT NULL,
      target_id text NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE hiscore_checks (
      account_id text PRIMARY KEY NOT NULL,
      next_check_at timestamp,
      checked_at timestamp,
      confirmed_at timestamp,
      gained_at timestamp,
      misses smallint DEFAULT 0 NOT NULL,
      raised_from date,
      activity_ids text[] DEFAULT '{}' NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE name_changes (
      account_id text NOT NULL,
      old_name text NOT NULL,
      new_name text NOT NULL,
      changed_at timestamp DEFAULT now() NOT NULL,
      CONSTRAINT name_changes_account_id_changed_at_pk PRIMARY KEY(account_id,changed_at)
    )
  `;

  yield* sql`
    CREATE TABLE player_diaries (
      account_id text PRIMARY KEY NOT NULL,
      tiers integer[] NOT NULL,
      counts integer[] NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE player_history (
      account_id text NOT NULL,
      month date NOT NULL,
      days smallint[] NOT NULL,
      metrics smallint[] NOT NULL,
      totals integer[] NOT NULL,
      CONSTRAINT player_history_account_id_month_pk PRIMARY KEY(account_id,month)
    )
  `;

  yield* sql`
    CREATE TABLE player_items (
      account_id text PRIMARY KEY NOT NULL,
      ids integer[] NOT NULL,
      quantities integer[] NOT NULL,
      logged_at timestamp[] NOT NULL,
      CONSTRAINT player_items_same_length CHECK (cardinality(player_items.ids) = cardinality(player_items.quantities) and cardinality(player_items.ids) = cardinality(player_items.logged_at))
    )
  `;

  yield* sql`
    CREATE TABLE player_quests (
      account_id text PRIMARY KEY NOT NULL,
      started integer[] NOT NULL,
      finished integer[] NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE player_skills (
      account_id text PRIMARY KEY NOT NULL,
      xp integer[] NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE profile_tokens (
      token_hash text PRIMARY KEY NOT NULL,
      kind text NOT NULL,
      account_id text NOT NULL,
      expires_at timestamp NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE refused_profiles (
      account_id text PRIMARY KEY NOT NULL,
      username text NOT NULL,
      sign text,
      is_on_hiscores boolean DEFAULT false NOT NULL,
      days integer DEFAULT 1 NOT NULL,
      is_allowed boolean DEFAULT false NOT NULL,
      first_refused_at timestamp DEFAULT now() NOT NULL,
      last_refused_at timestamp DEFAULT now() NOT NULL
    )
  `;

  yield* sql`
    CREATE TABLE supporters (
      account_id text PRIMARY KEY NOT NULL,
      cosmetics jsonb DEFAULT '{}'::jsonb NOT NULL,
      is_early_supporter boolean DEFAULT false NOT NULL,
      patreon_user_id text,
      patreon_tier text,
      has_patreon_clan_page boolean DEFAULT false NOT NULL,
      has_free_clan_perks boolean DEFAULT false NOT NULL,
      is_clan_editor boolean DEFAULT false NOT NULL,
      updated_at timestamp DEFAULT now() NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;

  yield* sql`
    ALTER TABLE boss_records ADD CONSTRAINT boss_records_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE no action ON UPDATE no action
  `;

  yield* sql`
    ALTER TABLE clan_activities ADD CONSTRAINT clan_activities_activity_id_activities_id_fk FOREIGN KEY (activity_id) REFERENCES activities(id) ON DELETE cascade ON UPDATE no action
  `;

  yield* sql`
    ALTER TABLE clan_pages ADD CONSTRAINT clan_pages_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE cascade ON UPDATE no action
  `;

  yield* sql`
    ALTER TABLE clan_reports ADD CONSTRAINT clan_reports_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE cascade ON UPDATE no action
  `;

  yield* sql`
    ALTER TABLE combat_achievement_varps ADD CONSTRAINT combat_achievement_varps_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE no action ON UPDATE no action
  `;

  yield* sql`
    ALTER TABLE hiscore_checks ADD CONSTRAINT hiscore_checks_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE cascade ON UPDATE no action
  `;

  yield* sql`
    ALTER TABLE name_changes ADD CONSTRAINT name_changes_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE cascade ON UPDATE no action
  `;

  yield* sql`
    ALTER TABLE player_diaries ADD CONSTRAINT player_diaries_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE cascade ON UPDATE no action
  `;

  yield* sql`
    ALTER TABLE player_history ADD CONSTRAINT player_history_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE cascade ON UPDATE no action
  `;

  yield* sql`
    ALTER TABLE player_items ADD CONSTRAINT player_items_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE cascade ON UPDATE no action
  `;

  yield* sql`
    ALTER TABLE player_quests ADD CONSTRAINT player_quests_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE cascade ON UPDATE no action
  `;

  yield* sql`
    ALTER TABLE player_skills ADD CONSTRAINT player_skills_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE cascade ON UPDATE no action
  `;

  yield* sql`
    ALTER TABLE profile_tokens ADD CONSTRAINT profile_tokens_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE cascade ON UPDATE no action
  `;

  yield* sql`
    ALTER TABLE supporters ADD CONSTRAINT supporters_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE cascade ON UPDATE no action
  `;

  yield* sql`
    CREATE UNIQUE INDEX accounts_username_unique_index ON accounts USING btree (lower(username))
  `;

  yield* sql`
    CREATE INDEX accounts_username_pattern_index ON accounts USING btree (lower(username) text_pattern_ops)
  `;

  yield* sql`
    CREATE INDEX accounts_pending_username_index ON accounts USING btree (lower(pending_username))
  `;

  yield* sql`
    CREATE INDEX accounts_clan_name_index ON accounts USING btree (lower(clan_name))
  `;

  yield* sql`
    CREATE INDEX accounts_clan_name_pattern_index ON accounts USING btree (lower(clan_name) text_pattern_ops)
  `;

  yield* sql`
    CREATE INDEX accounts_group_name_index ON accounts USING btree (lower(group_name))
  `;

  yield* sql`
    CREATE INDEX accounts_clan_members_sorted_index ON accounts USING btree (lower(clan_name),clan_rank,lower(username))
  `;

  yield* sql`
    CREATE INDEX activities_account_id_created_at_id_index ON activities USING btree (account_id,created_at,id)
  `;

  yield* sql`
    CREATE INDEX activities_account_id_type_created_at_index ON activities USING btree (account_id,type,created_at)
  `;

  yield* sql`
    CREATE UNIQUE INDEX api_keys_key_hash_unique_index ON api_keys USING btree (key_hash)
  `;

  yield* sql`
    CREATE INDEX clan_activities_name_created_at_id_index ON clan_activities USING btree (clan_name,created_at,activity_id)
  `;

  yield* sql`
    CREATE INDEX clan_activities_name_type_created_at_id_index ON clan_activities USING btree (clan_name,activity_type,created_at,activity_id)
  `;

  yield* sql`
    CREATE UNIQUE INDEX clan_pages_approved_clan_name_unique_index ON clan_pages USING btree (lower(clan_name)) WHERE clan_pages.status = 'approved'
  `;

  yield* sql`
    CREATE INDEX discord_users_account_id_index ON discord_users USING btree (account_id)
  `;

  yield* sql`
    CREATE INDEX discord_users_rsn_index ON discord_users USING btree (rsn)
  `;

  yield* sql`
    CREATE UNIQUE INDEX discord_watches_channel_target_unique_index ON discord_watches USING btree (channel_id,target_type,target_id)
  `;

  yield* sql`
    CREATE INDEX discord_watches_target_index ON discord_watches USING btree (target_type,target_id)
  `;

  yield* sql`
    CREATE INDEX discord_watches_target_type_lower_target_id_index ON discord_watches USING btree (target_type,lower(target_id))
  `;

  yield* sql`
    CREATE INDEX hiscore_checks_next_check_at_index ON hiscore_checks USING btree (next_check_at) WHERE hiscore_checks.next_check_at is not null
  `;

  yield* sql`
    CREATE INDEX profile_tokens_account_id_index ON profile_tokens USING btree (account_id)
  `;

  yield* sql`
    CREATE INDEX profile_tokens_expires_at_index ON profile_tokens USING btree (expires_at)
  `;

  yield* sql`
    CREATE INDEX supporters_patreon_user_id_index ON supporters USING btree (patreon_user_id)
  `;

  yield* sql`
    CREATE UNIQUE INDEX supporters_patreon_clan_page_unique_index ON supporters USING btree (patreon_user_id) WHERE supporters.has_patreon_clan_page
  `;
});
