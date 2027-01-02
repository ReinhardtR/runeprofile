import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { PatreonConnection } from "@runeprofile/contract/site/customize";
import { AccountId } from "@runeprofile/domain/account";
import {
  CLAN_OWNER_RANK,
  ClanLinks,
  ClanPage,
  ClanPageStatus,
} from "@runeprofile/domain/clan";

import { patreonConnection } from "../supporters/supporters-sql.ts";

const Editor = Schema.Struct({
  username: Schema.String,
  clanName: Schema.NullOr(Schema.String),
  /** Whether they may change the page of that clan. */
  canEdit: Schema.Boolean,
  /** The Patreon that pays for the page. Null when they get it for free. */
  paidBy: Schema.NullOr(Schema.String),
  hasFreePerks: Schema.Boolean,
  /** Whether it is this page that the Patreon covers. */
  isCovered: Schema.Boolean,
  /** The other profile that it covers the page of. */
  elsewhere: Schema.NullOr(Schema.String),
  patreon: Schema.NullOr(PatreonConnection),
  page: Schema.NullOr(
    Schema.Struct({
      ...ClanPage.fields,
      clanName: Schema.String,
      status: ClanPageStatus,
    }),
  ),
});
export type Editor = typeof Editor.Type;

/** Without the images that stay as they are. */
const Change = Schema.Struct({
  clanName: Schema.String,
  links: Schema.fromJsonString(ClanLinks),
  logo: Schema.optionalKey(Schema.NullOr(Schema.String)),
  banner: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

const WaitingPage = Schema.Struct({
  accountId: AccountId,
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
          username,
          nullif(clan_name, '') as clan_name,
          coalesce(clan_name, '') <> ''
            and (clan_rank is not distinct from ${CLAN_OWNER_RANK}
              or is_clan_editor is true) as can_edit,
          paid_by,
          has_free_clan_perks is true as has_free_perks,
          paid_by is null or has_patreon_clan_page as is_covered,
          (
            select others.username
            from supporters other join accounts others on others.id = other.account_id
            where other.patreon_user_id = paid_by
              and other.account_id <> accounts.id
              and other.has_patreon_clan_page
              and not other.has_free_clan_perks
          ) as elsewhere,
          ${patreonConnection(sql)} as patreon,
          (
            select json_build_object(
              'clanName', clan_name,
              'status', status,
              'logo', logo,
              'banner', banner,
              'links', links
            )
            from clan_pages where account_id = accounts.id
          ) as page
        from accounts
        left join supporters on supporters.account_id = accounts.id
        left join lateral (
          select patreon_user_id as paid_by
          where patreon_tier = 'clan' and not has_free_clan_perks
        ) payment on true
        where accounts.id = ${id}
      `,
    }),
    Effect.orDie,
  );

  /** None when we blocked the page. */
  const save = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({ accountId: AccountId, change: Change }),
      Result: Schema.Struct({ accountId: AccountId }),
      execute: ({ accountId, change }) => sql`
        insert into clan_pages ${sql.insert({ accountId, ...change })}
        on conflict (account_id) do update set
          ${sql.update(change)},
          -- We approve a page for one clan.
          status = case
            when lower(clan_pages.clan_name) = lower(excluded.clan_name)
              and clan_pages.status <> 'replaced'
            then clan_pages.status
            else 'pending'
          end,
          updated_at = now()
        where clan_pages.status <> 'blocked'
        returning account_id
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
        select account_id, clan_pages.clan_name, username
        from clan_pages join accounts on accounts.id = account_id
        where status = 'pending'
          -- We are told right after it is saved.
          and clan_pages.updated_at < now() - interval '5 minutes'
        order by clan_pages.updated_at
      `,
    }),
    Effect.orDie,
  );

  return { findEditor, save, findWaiting };
});
