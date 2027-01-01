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
      ...ClanPage.fields,
      status: ClanPageStatus,
      isCovered: Schema.Boolean,
    }),
  ),
});
export type Editor = typeof Editor.Type;

const Payer = Schema.Struct({
  sponsorId: AccountId,
  /** Null when they get it for free. */
  patreonUserId: Schema.NullOr(Schema.String),
});

const WaitingPage = Schema.Struct({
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
              and other.sponsor_id <> accounts.id
              and other.clan_id is distinct from standing.clan_id
              and payer.has_free_clan_perks is not true
          ) as elsewhere,
          ${patreonConnection(sql)} as patreon,
          case when look.clan_id is not null then json_build_object(
            'status', status,
            'logo', logo,
            'banner', banner,
            'links', links,
            'isCovered', is_covered
          ) end as page
        from (${standingOf(sql, id)}) standing
        join accounts on accounts.id = ${id}
        left join supporters on supporters.account_id = accounts.id
        left join ${looks(sql)} look
          on look.clan_id = standing.clan_id and role is not null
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
        update clan_looks set patreon_user_id = null
        where patreon_user_id = ${patreonUserId} and clan_id <> ${clanId}
      `,
    }),
    Effect.orDie,
  );

  /** None when we blocked the page. */
  const save = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({
        clanId: Schema.Int,
        /** Without the images that stay as they are. */
        change: Schema.Struct({
          links: Schema.fromJsonString(ClanLinks),
          logo: Schema.optionalKey(Schema.NullOr(Schema.String)),
          banner: Schema.optionalKey(Schema.NullOr(Schema.String)),
        }),
        /** Null to keep who pays for it now. */
        payer: Schema.NullOr(Payer),
      }),
      Result: Schema.Struct({ clanId: Schema.Int }),
      execute: ({ clanId, change, payer }) => sql`
        insert into clan_looks ${sql.insert({ clanId, ...change, ...payer })}
        on conflict (clan_id) do update set
          ${sql.update({ ...change, ...payer })},
          updated_at = now()
        where clan_looks.status <> 'blocked'
        returning clan_id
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
        select clan_id, clan_name, sponsor as username
        from ${looks(sql)} look
        where status = 'pending'
          and not is_clan_blocked
          and sponsor is not null
          -- We are told right after it is saved.
          and updated_at < now() - interval '5 minutes'
        order by updated_at
      `,
    }),
    Effect.orDie,
  );

  return { findEditor, releaseOthers, save, findWaiting };
});
