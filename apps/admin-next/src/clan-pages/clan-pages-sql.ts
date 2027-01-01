import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { SeenPage, SentPage } from "./clan-pages-api.ts";

const Changed = Schema.Struct({ clanId: Schema.Int });

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const list = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: SentPage,
      execute: () => sql`
        select
          clan_id, name as clan_name, blocked_at is not null as is_clan_blocked,
          status, logo, banner, links, look.updated_at,
          (
            select count(*)::int from accounts as member
            where lower(member.clan_name) = lower(name)
          ) as member_count,
          (
            select json_build_object(
              'username', owner.username,
              'bannedName', bans.username,
              'accountType', owner.account_type
            )
            from accounts as owner
            left join bans on bans.account_id = owner.id
            where owner.id = owner_id
          ) as owner,
          (
            select count(*)::int from clan_staff
            where clan_staff.clan_id = clans.id
          ) as staff_count,
          (
            select json_build_object(
              'username', sponsor.username,
              'bannedName', bans.username,
              'accountType', sponsor.account_type,
              'isInClan', lower(sponsor.clan_name) = lower(name) is true,
              'hasFreeClanPerks', has_free_clan_perks is true,
              'patreonTier', patreon_tier,
              'isPatreonForThis',
                supporters.patreon_user_id = look.patreon_user_id is true
            )
            from accounts as sponsor
            left join bans on bans.account_id = sponsor.id
            left join supporters on supporters.account_id = sponsor.id
            where sponsor.id = sponsor_id
          ) as sponsor
        from clan_looks as look join clans on clans.id = clan_id
        order by
          array_position(array['pending', 'approved', 'blocked'], status),
          look.updated_at
      `,
    }),
    Effect.orDie,
  );

  /** The version that the admin saw, of a clan that still has that name. */
  const isSeen = ({
    clanId,
    clanName,
    updatedAt,
  }: typeof SeenPage.Encoded) => sql`
    clan_id = ${clanId}
    and updated_at = ${updatedAt}
    and exists (
      select from clans where clans.id = clan_id and name = ${clanName}
    )
  `;

  const approve = flow(
    SqlSchema.findOneOption({
      Request: SeenPage,
      Result: Changed,
      execute: (seen) => sql`
        update clan_looks set status = 'approved'
        where ${isSeen(seen)} and status = 'pending'
        returning clan_id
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
      execute: (seen) => sql`
        select logo, banner from clan_looks
        where ${isSeen(seen)} and status <> 'blocked'
        for update
      `,
    }),
    Effect.orDie,
  );

  const block = flow(
    SqlSchema.void({
      Request: Schema.Int,
      execute: (clanId) => sql`
        update clan_looks set
          status = 'blocked',
          logo = null,
          banner = null,
          links = '{}',
          updated_at = now()
        where clan_id = ${clanId}
      `,
    }),
    Effect.orDie,
  );

  /** Blocking it left nothing on it, so the clan starts over. */
  const unblock = flow(
    SqlSchema.findOneOption({
      Request: SeenPage,
      Result: Changed,
      execute: (seen) => sql`
        delete from clan_looks
        where ${isSeen(seen)} and status = 'blocked'
        returning clan_id
      `,
    }),
    Effect.orDie,
  );

  return { list, approve, lockImages, block, unblock };
});
