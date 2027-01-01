import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { PatreonConnection } from "@runeprofile/contract/site/customize";
import { AccountId } from "@runeprofile/domain/account";
import {
  ClanLinks,
  ClanPage,
  ClanPageStatus,
  ClanRole,
} from "@runeprofile/domain/clan";

import { patreonConnection } from "../supporters/supporters-sql.ts";
import { standingOf } from "./clan-access-sql.ts";
import { looks } from "./clan-looks-sql.ts";

const Look = Schema.Struct({ id: Schema.Int, ...ClanPage.fields });

const Editor = Schema.Struct({
  username: Schema.String,
  clanName: Schema.NullOr(Schema.String),
  /** Without one they can't change the page, or see what waits for us. */
  role: Schema.NullOr(ClanRole),
  /** Who else pays for it already. */
  sharedBy: Schema.NullOr(Schema.String),
  /** Their Patreon, when that is what has to pay for the page. */
  paidBy: Schema.NullOr(Schema.String),
  hasFreePerks: Schema.Boolean,
  /** The other profile that this Patreon covers the page of. */
  elsewhere: Schema.NullOr(Schema.String),
  patreon: Schema.NullOr(PatreonConnection),
  page: Schema.NullOr(
    Schema.Struct({
      ...Look.fields,
      status: ClanPageStatus,
      isCovered: Schema.Boolean,
      /** We approved something of whoever owns the clan now. */
      isOfThisOwner: Schema.Boolean,
    }),
  ),
  /** A change to a page that shows, which we have to approve first. */
  waiting: Schema.NullOr(Look),
});
export type Editor = typeof Editor.Type;

const Payer = Schema.Struct({
  clanId: Schema.Int,
  sponsorId: AccountId,
  /** Null when they get it for free. */
  patreonUserId: Schema.NullOr(Schema.String),
});

/** Without the images that stay as they are. */
const Change = Schema.Struct({
  links: Schema.fromJsonString(ClanLinks),
  logo: Schema.optionalKey(Schema.NullOr(Schema.String)),
  banner: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

const WaitingPage = Schema.Struct({
  id: Schema.Int,
  clanId: Schema.Int,
  clanName: Schema.String,
  username: Schema.String,
});
export interface WaitingPage extends Schema.Schema.Type<typeof WaitingPage> {}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const findEditor = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Editor,
      execute: (id) => sql`
        select
          standing.username,
          standing.clan_name,
          role,
          shared_by,
          paid_by,
          has_free_clan_perks is true as has_free_perks,
          (
            select other.sponsor
            from ${looks(sql)} other
            left join supporters payer on payer.account_id = other.sponsor_id
            where other.patreon_user_id = paid_by
              and not other.is_change
              and other.sponsor_id <> accounts.id
              and other.clan_id is distinct from standing.clan_id
              and payer.has_free_clan_perks is not true
          ) as elsewhere,
          ${patreonConnection(sql)} as patreon,
          case when look.id is not null then json_build_object(
            'id', look.id,
            'status', look.status,
            'logo', look.logo,
            'banner', look.banner,
            'links', look.links,
            'isCovered', is_covered,
            'isOfThisOwner',
              look.claimed_at is null
              or coalesce(look.approved_at >= look.claimed_at, false)
          ) end as page,
          case when waiting.id is not null then json_build_object(
            'id', waiting.id,
            'logo', waiting.logo,
            'banner', waiting.banner,
            'links', waiting.links
          ) end as waiting
        from (${standingOf(sql, id)}) standing
        join accounts on accounts.id = ${id}
        left join supporters on supporters.account_id = accounts.id
        left join ${looks(sql)} look
          on look.clan_id = standing.clan_id
          and role is not null
          and not look.is_change
        left join clan_looks waiting
          on waiting.clan_id = look.clan_id
          and waiting.id <> look.id
        cross join lateral (
          select case
            when is_covered and sponsor_id <> accounts.id then sponsor
          end as shared_by
        ) sharing
        cross join lateral (
          select case
            when shared_by is null and patreon_tier = 'clan'
              and not has_free_clan_perks
            then supporters.patreon_user_id
          end as paid_by
        ) payment
      `,
    }),
    Effect.orDie,
  );

  /** Takes a Patreon off the page of any other clan, which stops showing. */
  const releaseOthers = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        clanId: Schema.Int,
        patreonUserId: Schema.String,
      }),
      execute: ({ clanId, patreonUserId }) => sql`
        update clan_sponsors set patreon_user_id = null
        where patreon_user_id = ${patreonUserId} and clan_id <> ${clanId}
      `,
    }),
    Effect.orDie,
  );

  const savePayer = flow(
    SqlSchema.void({
      Request: Payer,
      execute: (payer) => sql`
        insert into clan_sponsors ${sql.insert(payer)}
        on conflict (clan_id) do update set
          sponsor_id = excluded.sponsor_id,
          patreon_user_id = excluded.patreon_user_id
      `,
    }),
    Effect.orDie,
  );

  /** One that waits for us. */
  const add = flow(
    SqlSchema.findOne({
      Request: Schema.Struct({ clanId: Schema.Int, ...Change.fields }),
      Result: Schema.Struct({ id: Schema.Int }),
      execute: (look) => sql`
        insert into clan_looks ${sql.insert(look)} returning id
      `,
    }),
    Effect.orDie,
  );

  const change = flow(
    SqlSchema.void({
      Request: Schema.Struct({ id: Schema.Int, change: Change }),
      execute: ({ id, change }) => sql`
        update clan_looks set ${sql.update(change)}, updated_at = now()
        where id = ${id}
      `,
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

  /** The ones that we have to approve. */
  const findWaiting = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: WaitingPage,
      execute: () => sql`
        select id, clan_id, clan_name, sponsor as username
        from ${looks(sql)} look
        where status = 'pending'
          and not is_clan_blocked
          and not is_nameless
          and sponsor is not null
          -- We are told right after it is saved.
          and updated_at < now() - interval '5 minutes'
        order by updated_at
      `,
    }),
    Effect.orDie,
  );

  return {
    findEditor,
    releaseOthers,
    savePayer,
    add,
    change,
    findUnused,
    findWaiting,
  };
});
