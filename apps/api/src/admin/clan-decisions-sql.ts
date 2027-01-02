import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";

import { isCalled } from "../clans/clan-access-sql.ts";
import { isOpen } from "../clans/clan-syncs-sql.ts";

const Changed = Schema.Struct({ clanId: Schema.Int });

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const denyClaim = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({
        accountId: AccountId,
        clanName: Schema.String,
        createdAt: Schema.String,
      }),
      Result: Changed,
      execute: ({ accountId, clanName, createdAt }) => sql`
        update clan_claims set status = 'denied'
        from clans
        where clans.id = clan_id
          and ${isCalled(sql, sql`${clanName}`)}
          and account_id = ${accountId}
          and clan_claims.created_at = ${createdAt}::timestamp
          and status = 'pending'
        returning clan_id
      `,
    }),
    Effect.orDie,
  );

  /**
   * Who ran it goes, and the lists that came from them count as undone. The
   * owner gets a claim that we turned down, or they would just claim it again.
   */
  const takeBack = flow(
    SqlSchema.void({
      Request: Schema.Struct({ clanId: Schema.Int, ownerId: AccountId }),
      execute: ({ clanId, ownerId }) =>
        sql.batch([
          sql`
            update clans set
              owner_id = null,
              owner_left_at = now(),
              claimed_at = null,
              given_by = null
            where id = ${clanId}
          `,
          sql`delete from clan_staff where clan_id = ${clanId}`,
          sql`
            update clan_rosters set undone_at = now() where clan_id = ${clanId}
          `,
          sql`
            delete from clan_syncs
            where clan_id = ${clanId} and ${isOpen(sql)}
          `,
          sql`
            insert into clan_claims (account_id, clan_id, status)
            values (${ownerId}, ${clanId}, 'denied')
            on conflict (account_id, clan_id) do update set status = 'denied'
          `,
        ]),
    }),
    Effect.orDie,
  );

  /** None when it already was. */
  const setBlocked = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({
        clanId: Schema.Int,
        isBlocked: Schema.Boolean,
      }),
      Result: Changed,
      execute: ({ clanId, isBlocked }) => sql`
        update clans set blocked_at = case when ${isBlocked} then now() end
        where id = ${clanId} and (blocked_at is null) = ${isBlocked}
        returning id as clan_id
      `,
    }),
    Effect.orDie,
  );

  return { denyClaim, takeBack, setBlocked };
});
