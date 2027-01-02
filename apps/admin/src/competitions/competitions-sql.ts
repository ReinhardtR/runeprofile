import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { ListedCompetition, SeenCompetition } from "./competitions-api.ts";

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const list = flow(
    SqlSchema.findAll({
      Request: Schema.String,
      Result: ListedCompetition,
      execute: (clanName) => sql`
        select
          competitions.id,
          title,
          case
            when stage in ('planned', 'ended') then stage else 'running'
          end as status,
          starts_at,
          ends_at,
          (
            select count(*)::int from competition_players
            where competition_id = competitions.id
          ) as player_count,
          case when maker.id is not null then json_build_object(
            'username', maker.username,
            'bannedName', bans.username,
            'accountType', maker.account_type
          ) end as maker
        from competitions
        join clans on clans.id = clan_id
        left join accounts as maker on maker.id = created_by
        left join bans on bans.account_id = created_by
        where lower(name) = ${clanName.toLowerCase()} and name_lost_at is null
        order by starts_at desc, competitions.id desc
      `,
    }),
    Effect.orDie,
  );

  const remove = flow(
    SqlSchema.findOneOption({
      Request: SeenCompetition,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: ({ id, clanName, title, startsAt, endsAt }) => sql`
        delete from competitions using clans
        where competitions.id = ${id}
          and title = ${title}
          and starts_at = ${startsAt}
          and ends_at = ${endsAt}
          and clans.id = clan_id
          and name = ${clanName}
          and name_lost_at is null
        returning competitions.id
      `,
    }),
    Effect.orDie,
  );

  return { list, remove };
});
