import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";
import { CLAN_OWNER_RANK } from "@runeprofile/domain/clan";

import { SeenPage, SentPage } from "./clan-pages-api.ts";

const Changed = Schema.Struct({ accountId: AccountId });

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const list = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: SentPage,
      execute: () => sql`
        select
          page.account_id, page.clan_name, status, logo, banner, links,
          page.updated_at,
          accounts.username,
          bans.username as banned_name,
          account_type,
          accounts.updated_at as last_synced_at,
          coalesce(lower(accounts.clan_name) = lower(page.clan_name), false)
            as is_in_clan,
          coalesce(accounts.clan_rank = ${CLAN_OWNER_RANK}, false) as is_owner,
          is_clan_editor is true as is_clan_editor,
          patreon_tier,
          has_patreon_clan_page is true as has_patreon_clan_page,
          has_free_clan_perks is true as has_free_clan_perks,
          member_count,
          other_owners,
          (
            select coalesce(bans.username, accounts.username)
            from clan_pages as other
            join accounts on accounts.id = other.account_id
            left join bans on bans.account_id = other.account_id
            where status = 'approved'
              and lower(other.clan_name) = lower(page.clan_name)
              and other.account_id <> page.account_id
          ) as replaces
        from clan_pages as page
        join accounts on accounts.id = page.account_id
        left join bans on bans.account_id = page.account_id
        left join supporters on supporters.account_id = page.account_id
        cross join lateral (
          select
            count(*)::int as member_count,
            coalesce(
              json_agg(username order by username) filter (
                where clan_rank = ${CLAN_OWNER_RANK} and id <> page.account_id
              ),
              '[]'
            ) as other_owners
          from accounts as member
          where lower(member.clan_name) = lower(page.clan_name)
        ) as members
        order by
          array_position(
            array['pending', 'approved', 'replaced', 'blocked'], status
          ),
          page.updated_at
      `,
    }),
    Effect.orDie,
  );

  /** All versions for a clan, so that only one can be approved at a time. */
  const lockClan = flow(
    SqlSchema.void({
      Request: Schema.String,
      execute: (clanName) => sql`
        select from clan_pages where lower(clan_name) = lower(${clanName})
        order by account_id
        for update
      `,
    }),
    Effect.orDie,
  );

  /** They stay as they are, for when their owner saves or we approve them. */
  const replaceOthers = flow(
    SqlSchema.void({
      Request: SeenPage,
      execute: ({ accountId, clanName }) => sql`
        update clan_pages set status = 'replaced'
        where lower(clan_name) = lower(${clanName})
          and status = 'approved'
          and account_id <> ${accountId}
      `,
    }),
    Effect.orDie,
  );

  const approve = flow(
    SqlSchema.findOneOption({
      Request: SeenPage,
      Result: Changed,
      execute: ({ accountId, clanName, updatedAt }) => sql`
        update clan_pages set status = 'approved'
        where account_id = ${accountId}
          and status in ('pending', 'replaced')
          and clan_name = ${clanName}
          and updated_at = ${updatedAt}
        returning account_id
      `,
    }),
    Effect.orDie,
  );

  const lockImages = flow(
    SqlSchema.findOneOption({
      Request: SeenPage,
      Result: Schema.Struct({
        logo: Schema.NullOr(Schema.String),
        banner: Schema.NullOr(Schema.String),
      }),
      execute: ({ accountId, clanName, updatedAt }) => sql`
        select logo, banner from clan_pages
        where account_id = ${accountId}
          and clan_name = ${clanName}
          and updated_at = ${updatedAt}
        for update
      `,
    }),
    Effect.orDie,
  );

  const block = flow(
    SqlSchema.void({
      Request: AccountId,
      execute: (accountId) => sql`
        update clan_pages set
          status = 'blocked',
          logo = null,
          banner = null,
          links = '{}',
          updated_at = now()
        where account_id = ${accountId}
      `,
    }),
    Effect.orDie,
  );

  /** Blocking it left nothing to judge, so its owner has to send it again. */
  const unblock = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Changed,
      execute: (accountId) => sql`
        update clan_pages set status = 'replaced'
        where account_id = ${accountId} and status = 'blocked'
        returning account_id
      `,
    }),
    Effect.orDie,
  );

  return {
    list,
    lockClan,
    replaceOthers,
    approve,
    lockImages,
    block,
    unblock,
  };
});
