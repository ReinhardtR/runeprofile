import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { SeenPage, SentPage } from "./clan-pages-api.ts";

const Images = Schema.Struct({
  logo: Schema.NullOr(Schema.String),
  banner: Schema.NullOr(Schema.String),
});

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const isChange = sql`(
    look.status = 'pending' and exists (
      select from clan_looks as shown
      where shown.clan_id = look.clan_id and shown.status <> 'pending'
    )
  )`;

  const list = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: SentPage,
      execute: () => sql`
        select
          look.id, look.clan_id, name as clan_name,
          blocked_at is not null as is_clan_blocked,
          status, ${isChange} as is_change, logo, banner, links,
          look.updated_at,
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
                supporters.patreon_user_id = clan_sponsors.patreon_user_id
                  is true
            )
            from clan_sponsors
            join accounts as sponsor on sponsor.id = sponsor_id
            left join bans on bans.account_id = sponsor.id
            left join supporters on supporters.account_id = sponsor.id
            where clan_sponsors.clan_id = clans.id
          ) as sponsor
        from clan_looks as look join clans on clans.id = look.clan_id
        where name_lost_at is null
        order by
          array_position(array['pending', 'approved', 'blocked'], status),
          look.updated_at
      `,
    }),
    Effect.orDie,
  );

  /** For a transaction: until it's over, nobody can change these pages. */
  const lockClan = flow(
    SqlSchema.void({
      Request: Schema.Int,
      execute: (id) =>
        sql`select from clans where id = ${id} for no key update`,
    }),
    Effect.orDie,
  );

  /** The version that the admin saw, of a clan that still has that name. */
  const findSeen = flow(
    SqlSchema.findOneOption({
      Request: SeenPage,
      Result: Schema.Struct({ isChange: Schema.Boolean }),
      execute: ({ id, clanId, clanName, status, updatedAt }) => sql`
        select ${isChange} as is_change
        from clan_looks as look join clans on clans.id = look.clan_id
        where look.id = ${id}
          and look.clan_id = ${clanId}
          and status = ${status}
          and look.updated_at = ${updatedAt}
          and name = ${clanName}
          and name_lost_at is null
      `,
    }),
    Effect.orDie,
  );

  /** With the images that were on them. */
  const removeOthers = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ id: Schema.Int, clanId: Schema.Int }),
      Result: Images,
      execute: ({ id, clanId }) => sql`
        delete from clan_looks where clan_id = ${clanId} and id <> ${id}
        returning logo, banner
      `,
    }),
    Effect.orDie,
  );

  const remove = flow(
    SqlSchema.findAll({
      Request: Schema.Int,
      Result: Images,
      execute: (id) =>
        sql`delete from clan_looks where id = ${id} returning logo, banner`,
    }),
    Effect.orDie,
  );

  /** As of when it was made: a later owner didn't make it. */
  const approve = flow(
    SqlSchema.void({
      Request: Schema.Int,
      execute: (id) => sql`
        update clan_looks set status = 'approved', approved_at = updated_at
        where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  const block = flow(
    SqlSchema.findAll({
      Request: Schema.Int,
      Result: Images,
      execute: (id) => sql`
        update clan_looks as look set
          status = 'blocked',
          logo = null,
          banner = null,
          links = '{}',
          approved_at = null,
          updated_at = now()
        from clan_looks as before
        where look.id = ${id} and before.id = look.id
        returning before.logo, before.banner
      `,
    }),
    Effect.orDie,
  );

  const removePayer = flow(
    SqlSchema.void({
      Request: Schema.Int,
      execute: (clanId) =>
        sql`delete from clan_sponsors where clan_id = ${clanId}`,
    }),
    Effect.orDie,
  );

  /** The images among these that no page has. */
  const findUnused = flow(
    SqlSchema.findAll({
      Request: Schema.Array(Schema.String),
      Result: Schema.Struct({ image: Schema.String }),
      execute: (images) => sql`
        select image from unnest(${images}::text[]) as image
        where not exists (
          select from clan_looks where logo = image or banner = image
        )
      `,
    }),
    Effect.orDie,
  );

  return {
    list,
    lockClan,
    findSeen,
    removeOthers,
    remove,
    approve,
    block,
    removePayer,
    findUnused,
  };
});
