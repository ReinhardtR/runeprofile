import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Customization } from "@runeprofile/contract/site/customize";
import { AccountId } from "@runeprofile/domain/account";
import { Cosmetics, Support, SupportTier } from "@runeprofile/domain/perks";

import { isCalled } from "../clans/clan-access-sql.ts";

/** A player's `Support`, in a query on `accounts`. */
export const support = (sql: SqlClient.SqlClient) => sql`(
  select json_build_object(
    'cosmetics', cosmetics,
    'isEarlySupporter', is_early_supporter,
    'patreonTier', patreon_tier
  )
  from supporters where account_id = accounts.id
)`;

/** Whose `Support` gives perks, in a query on `supporters`. See `perksOf`. */
export const isSupporting = (sql: SqlClient.SqlClient) =>
  sql`(is_early_supporter or patreon_tier is not null)`;

/** A player's `PatreonConnection`, in a query on `accounts`. */
export const patreonConnection = (sql: SqlClient.SqlClient) => sql`(
  select json_build_object(
    'tier', mine.patreon_tier,
    'otherProfiles', array(
      select other_accounts.username
      from supporters others
      join accounts other_accounts on other_accounts.id = others.account_id
      where others.patreon_user_id = mine.patreon_user_id
        and others.account_id <> mine.account_id
      order by other_accounts.username
    )
  )
  from supporters mine
  where mine.account_id = accounts.id and mine.patreon_user_id is not null
)`;

const PatreonProfile = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  tier: Schema.NullOr(SupportTier),
  /** Whether their clan page is the one that this Patreon covers. */
  hasClanPage: Schema.Boolean,
});
export type PatreonProfile = typeof PatreonProfile.Type;

/** A profile that a Patreon gave perks, which it hadn't before. */
const NewSupporter = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
});
export type NewSupporter = typeof NewSupporter.Type;

const Tier = Schema.Struct({
  userId: Schema.String,
  tier: Schema.NullOr(SupportTier),
});

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const find = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Schema.Struct({
        username: Customization.fields.username,
        support: Schema.NullOr(Support),
        patreon: Customization.fields.patreon,
      }),
      execute: (id) => sql`
        select
          username,
          ${support(sql)} as support,
          ${patreonConnection(sql)} as patreon
        from accounts where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  /** None when they don't support us. */
  const saveLook = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({
        accountId: AccountId,
        look: Schema.fromJsonString(Cosmetics),
      }),
      Result: Schema.Struct({ accountId: AccountId }),
      execute: ({ accountId, look }) => sql`
        update supporters set cosmetics = ${look}::jsonb, updated_at = now()
        where account_id = ${accountId}
          and (is_early_supporter or patreon_tier is not null)
        returning account_id
      `,
    }),
    Effect.orDie,
  );

  /**
   * For a transaction that changes a player's Patreon: nobody can save the page
   * of their clan until it is over. That locks the clan before the Patreon too,
   * or they could wait for each other.
   */
  const lockClanOf = flow(
    SqlSchema.void({
      Request: AccountId,
      execute: (id) => sql`
        select from clans
        where lower(name) = (
          select lower(clan_name) from accounts where id = ${id}
        )
        for no key update
      `,
    }),
    Effect.orDie,
  );

  /**
   * For a transaction that changes what a Patreon is for: until it is over, no
   * other one can. So the limits always hold.
   */
  const lockPatreon = flow(
    SqlSchema.void({
      Request: Schema.String,
      execute: (userId) => sql`
        select pg_advisory_xact_lock(hashtextextended(${`patreon:${userId}`}, 0))
      `,
    }),
    Effect.orDie,
  );

  /** The other profiles of a Patreon, by name. */
  const findOtherProfiles = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ accountId: AccountId, userId: Schema.String }),
      Result: PatreonProfile,
      execute: ({ accountId, userId }) => sql`
        select
          account_id,
          username,
          patreon_tier as tier,
          not has_free_clan_perks and exists (
            select from clan_sponsors
            where sponsor_id = account_id
              and clan_sponsors.patreon_user_id = supporters.patreon_user_id
          ) as has_clan_page
        from supporters join accounts on accounts.id = account_id
        where patreon_user_id = ${userId} and account_id <> ${accountId}
        order by username
      `,
    }),
    Effect.orDie,
  );

  const findOwn = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Schema.Struct({
        userId: Schema.NullOr(Schema.String),
        /** The clan whose page only shows while their Patreon covers it. */
        clanToCover: Schema.NullOr(Schema.Int),
      }),
      execute: (id) => sql`
        select
          patreon_user_id as user_id,
          (
            select clan_id from clan_sponsors join clans on clans.id = clan_id
            where sponsor_id = accounts.id
              and ${isCalled(sql, sql`clan_name`)}
              and has_free_clan_perks is not true
          ) as clan_to_cover
        from accounts left join supporters on account_id = accounts.id
        where accounts.id = ${id}
      `,
    }),
    Effect.orDie,
  );

  const connect = flow(
    SqlSchema.void({
      Request: Schema.Struct({ ...Tier.fields, accountId: AccountId }),
      execute: ({ accountId, userId, tier }) => sql`
        insert into supporters (account_id, patreon_user_id, patreon_tier)
        values (${accountId}, ${userId}, ${tier})
        on conflict (account_id) do update set
          patreon_user_id = excluded.patreon_user_id,
          patreon_tier = excluded.patreon_tier,
          updated_at = now()
      `,
    }),
    Effect.orDie,
  );

  const disconnect = flow(
    SqlSchema.void({
      Request: AccountId,
      execute: (id) =>
        sql.batch([
          sql`
            update supporters set
              patreon_user_id = null,
              patreon_tier = null,
              -- Not used anymore, but only one of a Patreon can have it.
              has_patreon_clan_page = false,
              updated_at = now()
            where account_id = ${id}
          `,
          sql`
            update clan_sponsors set patreon_user_id = null
            where sponsor_id = ${id} and patreon_user_id is not null
          `,
        ]),
    }),
    Effect.orDie,
  );

  /** Makes a Patreon cover the page of this clan, and of no other. */
  const coverClanPage = flow(
    SqlSchema.void({
      Request: Schema.Struct({ clanId: Schema.Int, userId: Schema.String }),
      execute: ({ clanId, userId }) =>
        // Separately, as the database allows only one at any moment.
        sql.batch([
          sql`
            update clan_sponsors set patreon_user_id = null
            where patreon_user_id = ${userId}
          `,
          sql`
            update clan_sponsors set patreon_user_id = ${userId}
            where clan_id = ${clanId}
          `,
        ]),
    }),
    Effect.orDie,
  );

  /**
   * For all profiles of a Patreon that don't have this tier yet. Says who had
   * none before.
   */
  const setTier = flow(
    SqlSchema.findOne({
      Request: Schema.Struct({
        ...Tier.fields,
        /** Only those that have this one now. */
        from: Schema.optionalKey(Tier.fields.tier),
      }),
      Result: Schema.Struct({
        isChanged: Schema.Boolean,
        newSupporters: Schema.Array(NewSupporter),
      }),
      execute: ({ userId, tier, from }) => sql`
        with changed as (
          update supporters set patreon_tier = ${tier}, updated_at = now()
          from accounts
          where accounts.id = account_id
            and patreon_user_id = ${userId}
            and patreon_tier is distinct from ${tier}
            ${from === undefined ? sql`` : sql`and patreon_tier is not distinct from ${from}`}
          returning account_id, username, old.patreon_tier as tier_before
        )
        select
          exists (select from changed) as is_changed,
          array(
            select json_build_object(
              'accountId', account_id,
              'username', username
            )
            from changed where tier_before is null
          ) as new_supporters
      `,
    }),
    Effect.orDie,
  );

  /** Every Patreon that is on a profile, with the tier we think it has. */
  const findConnected = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: Tier,
      execute: () => sql`
        select distinct patreon_user_id as user_id, patreon_tier as tier
        from supporters where patreon_user_id is not null
      `,
    }),
    Effect.orDie,
  );

  return {
    find,
    saveLook,
    lockClanOf,
    lockPatreon,
    findOtherProfiles,
    findOwn,
    connect,
    disconnect,
    coverClanPage,
    setTier,
    findConnected,
  };
});
