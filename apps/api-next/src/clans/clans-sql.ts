import { Array, Effect, Predicate, Schema, flow } from "effect";
import { SqlClient, SqlSchema, type Statement } from "effect/sql";

import { Direction } from "@runeprofile/contract/paging";
import { Member } from "@runeprofile/contract/site/clans";
import { ListedClan, SupportingClan } from "@runeprofile/contract/site/search";
import { Timestamp, nullIfInvalid } from "@runeprofile/database";
import { AccountId, StoredAccountType } from "@runeprofile/domain/account";
import { Activity } from "@runeprofile/domain/activity";
import { CLAN_OWNER_RANK, ClanPage, ClanRank } from "@runeprofile/domain/clan";
import { MomentEvent } from "@runeprofile/domain/clan-moments";
import { PerksOfSupport } from "@runeprofile/domain/perks";

import { FeedRequest } from "../activities/feed.ts";
import { isNotBanned } from "../bans/bans-sql.ts";
import { MemberCursor } from "../paging/cursor.ts";
import { startsWith } from "../search/starts-with.ts";
import { support } from "../supporters/supporters-sql.ts";

const player = {
  username: Schema.String,
  accountType: StoredAccountType,
  perks: PerksOfSupport,
};

const MemberRow = Schema.Struct({ ...player, clan: Member.fields.clan });

const FeedRow = Schema.Struct({
  id: Schema.String,
  createdAt: Timestamp.Timestamp,
  /** When it came into this feed. The feed is sorted by it. */
  addedAt: Timestamp.Timestamp,
  activity: nullIfInvalid(Activity),
  account: Schema.Struct({
    ...player,
    clanRank: Schema.NullOr(Schema.Finite),
    clanIcon: Schema.NullOr(Schema.Finite),
  }),
});
export interface FeedRow extends Schema.Schema.Type<typeof FeedRow> {}

const MOMENT_TYPES = MomentEvent.discriminants;

/** Only its own name finds a smaller clan. */
const SMALLEST_LISTED = 5;

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** Some have joined a clan without a rank yet. They don't show. */
  const hasRank = sql`
    clan_rank is not null and clan_icon is not null and clan_title <> ''
  `;
  const isMember = (clan: string) => sql`
    lower(clan_name) = ${clan.toLowerCase()} and ${hasRank}
  `;
  const memberColumns = sql`
    username,
    account_type,
    ${support(sql)} as perks,
    json_build_object(
      'name', clan_name, 'rank', clan_rank, 'icon', clan_icon, 'title', clan_title
    ) as clan
  `;

  const forwards = { order: sql.literal("asc"), after: sql.literal(">") };
  const backwards = { order: sql.literal("desc"), after: sql.literal("<") };

  const findMembers = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        clan: Schema.String,
        cursor: Schema.NullOr(Schema.toType(MemberCursor)),
        direction: Direction,
        limit: Schema.Int,
      }),
      Result: MemberRow,
      execute: ({ clan, cursor, direction, limit }) => {
        const { order, after } = direction === "next" ? forwards : backwards;
        const isAfterCursor = cursor
          ? sql`(-clan_rank, lower(username)) ${after} (${-cursor.rank}, lower(${cursor.username}))`
          : sql`true`;
        return sql`
          select ${memberColumns} from accounts
          where ${isMember(clan)} and ${isAfterCursor}
          order by -clan_rank ${order}, lower(username) ${order}
          limit ${limit}
        `;
      },
    }),
    Effect.orDie,
  );

  const findAllMembers = flow(
    SqlSchema.findAll({
      Request: Schema.String,
      Result: MemberRow,
      execute: (clan) => sql`
        select ${memberColumns} from accounts
        where ${isMember(clan)}
        order by clan_rank desc, lower(username)
      `,
    }),
    Effect.orDie,
  );

  const countMembers = flow(
    SqlSchema.findOne({
      Request: Schema.String,
      Result: Schema.Struct({ total: Schema.Finite }),
      execute: (clan) => sql`
        select count(*)::int as total from accounts where ${isMember(clan)}
      `,
    }),
    Effect.orDie,
  );

  /**
   * The pages that show. Gone as soon as whoever made it leaves, may not edit it
   * anymore or stops supporting. Coming back brings it back.
   */
  const pages = sql`(
    select lower(clan_pages.clan_name) as clan, logo, banner, links
    from clan_pages
    join accounts on accounts.id = clan_pages.account_id
    join supporters on supporters.account_id = clan_pages.account_id
    where lower(accounts.clan_name) = lower(clan_pages.clan_name)
      and status = 'approved'
      and (clan_rank = ${CLAN_OWNER_RANK} or is_clan_editor)
      and (
        has_free_clan_perks
        or (patreon_tier = 'clan' and has_patreon_clan_page)
      )
  ) pages`;

  /** Clans, for a list of them. A few friends aren't a clan yet. */
  const clansWhere = (
    where: Statement.Fragment,
    having: Statement.Fragment = sql`true`,
  ) => sql`
    select
      min(clan_name) as name,
      count(*)::int as members,
      count(*) filter (where updated_at >= now() - interval '7 days')::int
        as active
    from accounts
    where ${where} and ${hasRank} and ${isNotBanned(sql)}
    group by lower(clan_name)
    having ${having}
  `;
  const isLarge = sql`count(*) >= ${SMALLEST_LISTED}`;

  /**
   * The first ones, and all with a page. There are few of those, so they are
   * looked up apart.
   */
  const search = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ start: Schema.String, limit: Schema.Int }),
      Result: Schema.Struct({
        ...ListedClan.fields,
        hasPage: Schema.Boolean,
        logo: Schema.NullOr(Schema.String),
      }),
      execute: ({ start, limit }) => sql`
        with found as (
          (${clansWhere(sql`lower(clan_name) in (
            select clan from ${pages}
            where ${startsWith(sql, sql`clan`, start)}
          )`)})
          union
          (
            ${clansWhere(
              startsWith(sql, sql`clan_name`, start),
              sql`${isLarge} or lower(clan_name) = ${start.toLowerCase()}`,
            )}
            order by lower(clan_name) using ~<~
            limit ${limit}
          )
        )
        select name, members, active, clan is not null as has_page, logo
        from found left join ${pages} on clan = lower(name)
        order by lower(name) using ~<~
      `,
    }),
    Effect.orDie,
  );

  const mostActiveFirst = sql`active desc, members desc, lower(name)`;

  /** Reads every player. */
  const countAll = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: ListedClan,
      execute: () => sql`
        select * from (${clansWhere(sql`clan_name <> ''`, isLarge)}) clans
        order by ${mostActiveFirst}
      `,
    }),
    Effect.orDie,
  );

  const findSupporting = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: SupportingClan,
      execute: () => sql`
        select name, members, active, logo, banner
        from (${clansWhere(sql`lower(clan_name) in (select clan from ${pages})`)}) clans
        join ${pages} on clan = lower(name)
        order by ${mostActiveFirst}
      `,
    }),
    Effect.orDie,
  );

  const findPage = flow(
    SqlSchema.findOneOption({
      Request: Schema.String,
      Result: ClanPage,
      execute: (clan) => sql`
        select logo, banner, links from ${pages}
        where clan = ${clan.toLowerCase()}
      `,
    }),
    Effect.orDie,
  );

  const findActivities = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        ...FeedRequest.fields,
        clan: Schema.String,
      }),
      Result: FeedRow,
      execute: ({ clan, types, from, to, cursor, direction, limit }) => {
        const { order, after } = direction === "next" ? backwards : forwards;
        const place = sql`(clan_activities.created_at, activity_id)`;
        const conditions = [
          sql`clan_activities.clan_name = ${clan.toLowerCase()}`,
          isNotBanned(sql),
          ...(types.length > 0 ? [sql.in("activity_type", types)] : []),
          ...(from
            ? [sql`clan_activities.created_at >= ${from}::timestamp`]
            : []),
          ...(to ? [sql`clan_activities.created_at <= ${to}::timestamp`] : []),
          ...(cursor
            ? [sql`${place} ${after} (${cursor.at}::timestamp, ${cursor.id})`]
            : []),
        ];
        return sql`
          select
            activities.id,
            activities.created_at,
            json_build_object('type', type, 'data', data) as activity,
            clan_activities.created_at as added_at,
            json_build_object(
              'username', username,
              'accountType', account_type,
              'perks', ${support(sql)},
              'clanRank', clan_rank,
              'clanIcon', clan_icon
            ) as account
          from clan_activities
          join activities on activities.id = activity_id
          join accounts on accounts.id = account_id
          where ${sql.and(conditions)}
          order by clan_activities.created_at ${order}, activity_id ${order}
          limit ${limit}
        `;
      },
    }),
    Effect.orDie,
  );

  /** Newest first. */
  const findMomentEvents = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        clan: Schema.String,
        since: Schema.DateTimeUtcFromString,
      }),
      Result: nullIfInvalid(MomentEvent),
      execute: ({ clan, since }) => sql`
        select
          activities.id,
          account_id,
          type,
          data,
          floor(extract(epoch from clan_activities.created_at) * 1000)::float8 as at
        from clan_activities
        join activities on activities.id = activity_id
        where clan_activities.clan_name = ${clan.toLowerCase()}
          and ${sql.in("activity_type", MOMENT_TYPES)}
          and clan_activities.created_at >= ${since}::timestamp
        order by clan_activities.created_at desc, activity_id desc
      `,
    }),
    Effect.orDie,
    Effect.map(Array.filter(Predicate.isNotNull)),
  );

  const findMembersById = flow(
    SqlSchema.findAll({
      Request: Schema.String,
      Result: Schema.Struct({ id: AccountId, ...player, clan: ClanRank }),
      execute: (clan) => sql`
        select id, ${memberColumns} from accounts where ${isMember(clan)}
      `,
    }),
    Effect.orDie,
  );

  return {
    findMembers,
    findAllMembers,
    search,
    countAll,
    findSupporting,
    countMembers,
    findPage,
    findActivities,
    findMomentEvents,
    findMembersById,
  };
});
