import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  // Syncs wait for whatever locks accounts: better to fail and try again.
  yield* sql`SET LOCAL lock_timeout = '2s'`;
  // In the order of a sync, or they can wait for each other.
  yield* sql`LOCK TABLE accounts IN SHARE ROW EXCLUSIVE MODE`;
  yield* sql`LOCK TABLE clan_pages, supporters, clan_reports IN SHARE MODE`;

  // One that lost its name to another clan keeps the last one it had. Without an
  // owner, `owner_left_at` is since when, unless it never had one.
  yield* sql`
    CREATE TABLE clans (
      id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
      name text NOT NULL,
      name_lost_at timestamp,
      owner_id text REFERENCES accounts(id) ON DELETE set null,
      claimed_at timestamp,
      owner_left_at timestamp,
      given_by text,
      blocked_at timestamp,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;
  yield* sql`CREATE UNIQUE INDEX clans_name_unique_index ON clans USING btree (lower(name)) WHERE name_lost_at is null`;
  yield* sql`CREATE UNIQUE INDEX clans_owner_id_unique_index ON clans USING btree (owner_id)`;

  yield* sql`
    CREATE TABLE clan_staff (
      account_id text PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE cascade,
      clan_id integer NOT NULL REFERENCES clans(id) ON DELETE cascade,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;
  yield* sql`CREATE INDEX clan_staff_clan_id_index ON clan_staff USING btree (clan_id)`;

  // One that we turned down stays when the profile goes, which can come back.
  yield* sql`
    CREATE TABLE clan_claims (
      account_id text NOT NULL,
      clan_id integer NOT NULL REFERENCES clans(id) ON DELETE cascade,
      status text DEFAULT 'pending' NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL,
      PRIMARY KEY (account_id, clan_id)
    )
  `;
  yield* sql`CREATE INDEX clan_claims_clan_id_index ON clan_claims USING btree (clan_id)`;

  // The one that shows, and a change that waits for us.
  yield* sql`
    CREATE TABLE clan_looks (
      id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
      clan_id integer NOT NULL REFERENCES clans(id) ON DELETE cascade,
      status text DEFAULT 'pending' NOT NULL,
      logo text,
      banner text,
      links jsonb DEFAULT '{}'::jsonb NOT NULL,
      approved_at timestamp,
      updated_at timestamp DEFAULT now() NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;
  yield* sql`CREATE UNIQUE INDEX clan_looks_clan_id_unique_index ON clan_looks USING btree (clan_id, (status = 'pending'))`;

  // Who pays for the page of a clan, whatever it looks like.
  yield* sql`
    CREATE TABLE clan_sponsors (
      clan_id integer PRIMARY KEY NOT NULL REFERENCES clans(id) ON DELETE cascade,
      sponsor_id text REFERENCES accounts(id) ON DELETE set null,
      patreon_user_id text
    )
  `;
  yield* sql`CREATE UNIQUE INDEX clan_sponsors_patreon_user_id_unique_index ON clan_sponsors USING btree (patreon_user_id)`;
  yield* sql`CREATE INDEX clan_sponsors_sponsor_id_index ON clan_sponsors USING btree (sponsor_id)`;

  yield* sql`
    CREATE TABLE clan_name_changes (
      clan_id integer NOT NULL REFERENCES clans(id) ON DELETE cascade,
      old_name text NOT NULL,
      new_name text NOT NULL,
      changed_at timestamp DEFAULT now() NOT NULL,
      PRIMARY KEY (clan_id, changed_at)
    )
  `;

  // The last list of the game that was applied. It has names without a profile.
  // One that was undone stays: competitions still need to know who was on it.
  yield* sql`
    CREATE TABLE clan_rosters (
      clan_id integer PRIMARY KEY NOT NULL REFERENCES clans(id) ON DELETE cascade,
      members jsonb NOT NULL,
      titles jsonb NOT NULL,
      sent_by text REFERENCES accounts(id) ON DELETE set null,
      taken_at timestamp NOT NULL,
      undone_at timestamp
    )
  `;
  // What a list changed, or would. Old values are kept to undo it, and the list
  // itself for as long as it waits.
  yield* sql`
    CREATE TABLE clan_syncs (
      id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
      clan_id integer NOT NULL REFERENCES clans(id) ON DELETE cascade,
      status text NOT NULL,
      changes jsonb NOT NULL,
      members jsonb,
      titles jsonb,
      removed_staff text[] DEFAULT '{}' NOT NULL,
      started_by text REFERENCES accounts(id) ON DELETE set null,
      taken_at timestamp NOT NULL,
      applied_at timestamp,
      undone_at timestamp,
      created_at timestamp DEFAULT now() NOT NULL
    )
  `;
  yield* sql`CREATE INDEX clan_syncs_clan_id_index ON clan_syncs USING btree (clan_id, created_at)`;
  yield* sql`CREATE UNIQUE INDEX clan_syncs_waiting_unique_index ON clan_syncs USING btree (clan_id) WHERE status = 'waiting'`;

  // For a clan without an owner or staff: who a few members didn't see in the
  // game. What it removed is kept, to put it back by hand.
  yield* sql`
    CREATE TABLE clan_member_checks (
      id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
      account_id text REFERENCES accounts(id) ON DELETE set null,
      clan_name text NOT NULL,
      missing text[] NOT NULL,
      removed jsonb,
      taken_at timestamp NOT NULL
    )
  `;
  yield* sql`CREATE UNIQUE INDEX clan_member_checks_account_id_day_unique_index ON clan_member_checks USING btree (account_id, (taken_at::date))`;
  yield* sql`CREATE INDEX clan_member_checks_lower_clan_name_index ON clan_member_checks USING btree (lower(clan_name))`;
  // Who is asked. Without it, anyone could make profiles with ids that are asked
  // on the days that they want.
  yield* sql`
    CREATE TABLE clan_member_check_seed (
      seed uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL
    )
  `;
  yield* sql`INSERT INTO clan_member_check_seed DEFAULT VALUES`;

  // For who owns a clan: what everyone in it says.
  yield* sql`CREATE INDEX clan_reports_lower_clan_name_index ON clan_reports USING btree (lower(clan_name))`;

  // Clans with a page, or someone an admin let change it.
  yield* sql`
    insert into clans (name)
    select distinct on (lower(name)) name from (
      select clan_name as name from clan_pages
      union all
      select clan_name from supporters join accounts on id = account_id
      where is_clan_editor and clan_name <> ''
    ) as names
    order by lower(name), name
  `;
  // An owner whose page an admin approved doesn't have to claim the clan.
  yield* sql`
    update clans set owner_id = accounts.id, claimed_at = now()
    from clan_pages join accounts on accounts.id = account_id
    where status = 'approved' and clan_rank = 126
      and lower(clan_pages.clan_name) = lower(clans.name)
      and lower(accounts.clan_name) = lower(clans.name)
  `;
  // Of the clan their page is for. Owners would keep it when they hand it over.
  yield* sql`
    insert into clan_staff (account_id, clan_id)
    select accounts.id, clans.id
    from supporters
    join accounts on accounts.id = supporters.account_id
    left join clan_pages on clan_pages.account_id = accounts.id
    join clans
      on lower(clans.name) = lower(coalesce(clan_pages.clan_name, accounts.clan_name))
    where is_clan_editor and owner_id is distinct from accounts.id
  `;
  // One page for each clan: first one that shows or would once approved. One that
  // was turned down only when there is no other, and its maker can change the page
  // of the clan, as that was about them.
  yield* sql`
    with best_pages as (
      select distinct on (clans.id)
        clans.id as clan_id, clan_pages.status, logo, banner, links,
        clan_pages.account_id as sponsor_id,
        case when has_patreon_clan_page then patreon_user_id end
          as patreon_user_id,
        clan_pages.updated_at, clan_pages.created_at
      from clan_pages
      join clans on lower(clans.name) = lower(clan_pages.clan_name)
      join accounts on accounts.id = clan_pages.account_id
      left join supporters on supporters.account_id = clan_pages.account_id
      where clan_pages.status not in ('replaced', 'blocked')
        or clan_pages.status = 'blocked'
          and lower(accounts.clan_name) = lower(clans.name)
          and (clan_rank = 126 or is_clan_editor)
      order by
        clans.id,
        clan_pages.status <> 'blocked' desc,
        coalesce(
          lower(accounts.clan_name) = lower(clans.name)
            and (clan_rank = 126 or is_clan_editor)
            and not exists (
              select from bans where bans.account_id = accounts.id
            )
            and (
              has_free_clan_perks
              or (patreon_tier = 'clan' and has_patreon_clan_page)
            ),
          false
        ) desc,
        clan_pages.status = 'approved' desc,
        clan_pages.updated_at desc
    ), pages as (
      insert into clan_looks (
        clan_id, status, logo, banner, links, approved_at, updated_at, created_at
      )
      select
        clan_id, status, logo, banner, links,
        case when status = 'approved' then now() end, updated_at, created_at
      from best_pages
    )
    insert into clan_sponsors (clan_id, sponsor_id, patreon_user_id)
    select clan_id, sponsor_id, patreon_user_id from best_pages
  `;
});
