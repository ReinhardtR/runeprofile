import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";

const Session = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
});

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const save = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        kind: Schema.Literals(["link", "session"]),
        accountId: AccountId,
        hash: Schema.String,
        seconds: Schema.Finite,
      }),
      execute: ({ kind, accountId, hash, seconds }) => sql`
        insert into profile_tokens (token_hash, kind, account_id, expires_at)
        values (
          ${hash}, ${kind}, ${accountId}, now() + ${seconds} * interval '1 second'
        )
      `,
    }),
    Effect.orDie,
  );

  const removeLinks = flow(
    SqlSchema.void({
      Request: AccountId,
      execute: (accountId) => sql`
        delete from profile_tokens
        where account_id = ${accountId} and kind = 'link'
      `,
    }),
    Effect.orDie,
  );

  /** Of two at once, only one gets the row. */
  const takeLink = flow(
    SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Schema.Struct({ accountId: AccountId }),
      execute: (hash) => sql`
        delete from profile_tokens
        where token_hash = ${hash} and kind = 'link' and expires_at > now()
        returning account_id
      `,
    }),
    Effect.orDie,
  );

  const findSession = flow(
    SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Session,
      execute: (hash) => sql`
        select account_id, username
        from profile_tokens join accounts on accounts.id = account_id
        where token_hash = ${hash} and kind = 'session' and expires_at > now()
      `,
    }),
    Effect.orDie,
  );

  const remove = flow(
    SqlSchema.void({
      Request: Schema.String,
      execute: (hash) =>
        sql`delete from profile_tokens where token_hash = ${hash}`,
    }),
    Effect.orDie,
  );

  const removeExpired = flow(
    SqlSchema.void({
      Request: Schema.Void,
      execute: () => sql`delete from profile_tokens where expires_at <= now()`,
    }),
    Effect.orDie,
  );

  return {
    save,
    removeLinks,
    takeLink,
    findSession,
    remove,
    removeExpired,
  };
});
