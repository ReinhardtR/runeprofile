import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import type { AccountId } from "@runeprofile/domain/account";

import { accountIdOf, insertMember } from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { TestLayer } from "../testing/world.ts";
import { Sessions } from "./sessions.ts";

const EXAMPLE = accountIdOf("Example");

const withExample = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.andThen(insertMember("Example"), test).pipe(Effect.provide(TestLayer));

const logIn = Effect.fnUntraced(function* (id: AccountId = EXAMPLE) {
  const sessions = yield* Sessions;
  return (yield* sessions.start(yield* sessions.createLink(id))).token;
});

const tokens = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql<{ readonly tokenHash: string; readonly kind: string }>`
    select token_hash, kind from profile_tokens order by kind
  `;
});

/** Every token that there is ran out a second ago. */
const expireAll = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    update profile_tokens set expires_at = now() - interval '1 second'
  `;
});

describe("a link", () => {
  it.effect("works once", () =>
    Effect.gen(function* () {
      const sessions = yield* Sessions;
      const link = yield* sessions.createLink(EXAMPLE);
      const { token, accountId } = yield* sessions.start(link);
      assert.strictEqual(accountId, EXAMPLE);
      const session = yield* sessions.get(token);
      assert.strictEqual(session.accountId, EXAMPLE);
      assert.strictEqual(session.username, "Example");
      assert.strictEqual(
        yield* tagOf(sessions.start(link)),
        "LoginLinkExpired",
      );
    }).pipe(withExample),
  );

  it.effect("stops working when there is a newer one", () =>
    Effect.gen(function* () {
      const sessions = yield* Sessions;
      const old = yield* sessions.createLink(EXAMPLE);
      const session = yield* logIn();
      assert.strictEqual(yield* tagOf(sessions.start(old)), "LoginLinkExpired");
      // The sessions stay.
      yield* sessions.createLink(EXAMPLE);
      yield* sessions.get(session);
    }).pipe(withExample),
  );

  it.effect("isn't for someone we don't know, or who is banned", () =>
    Effect.gen(function* () {
      const sessions = yield* Sessions;
      const other = accountIdOf("Other");
      assert.strictEqual(
        yield* tagOf(sessions.createLink(other)),
        "AccountNotFound",
      );
      yield* insert("bans", {
        accountId: EXAMPLE,
        username: "Example",
        reason: "abuse",
      });
      assert.strictEqual(yield* tagOf(sessions.createLink(EXAMPLE)), "Banned");
      assert.deepStrictEqual(yield* tokens, []);
    }).pipe(withExample),
  );

  it.effect("lasts 5 minutes, and the session 7 days", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const sessions = yield* Sessions;
      yield* logIn();
      yield* sessions.createLink(EXAMPLE);
      assert.deepStrictEqual(
        yield* sql`
          select kind, (expires_at - created_at)::text as lifetime
          from profile_tokens order by kind
        `,
        [
          { kind: "link", lifetime: "00:05:00" },
          { kind: "session", lifetime: "7 days" },
        ],
      );
    }).pipe(withExample),
  );
});

it.effect("links and sessions run out", () =>
  Effect.gen(function* () {
    const sessions = yield* Sessions;
    const session = yield* logIn();
    const link = yield* sessions.createLink(EXAMPLE);
    yield* expireAll;
    assert.strictEqual(yield* tagOf(sessions.get(session)), "NotLoggedIn");
    assert.strictEqual(yield* tagOf(sessions.start(link)), "LoginLinkExpired");

    const fresh = yield* logIn();
    yield* sessions.removeExpired;
    assert.lengthOf(yield* tokens, 1);
    yield* sessions.get(fresh);
  }).pipe(withExample),
);

it.effect("a link isn't a session, or the other way around", () =>
  Effect.gen(function* () {
    const sessions = yield* Sessions;
    const session = yield* logIn();
    const link = yield* sessions.createLink(EXAMPLE);
    assert.strictEqual(yield* tagOf(sessions.get(link)), "NotLoggedIn");
    assert.strictEqual(
      yield* tagOf(sessions.start(session)),
      "LoginLinkExpired",
    );
    // Trying doesn't use them up.
    yield* sessions.get(session);
    yield* sessions.start(link);
  }).pipe(withExample),
);

it.effect("nobody can log in with what we save", () =>
  Effect.gen(function* () {
    const sessions = yield* Sessions;
    const session = yield* logIn();
    const link = yield* sessions.createLink(EXAMPLE);
    const saved = yield* tokens;
    assert.deepStrictEqual(
      saved.map(({ kind }) => kind),
      ["link", "session"],
    );
    for (const { tokenHash } of saved) {
      assert.notInclude([session, link], tokenHash);
      assert.strictEqual(yield* tagOf(sessions.get(tokenHash)), "NotLoggedIn");
      assert.strictEqual(
        yield* tagOf(sessions.start(tokenHash)),
        "LoginLinkExpired",
      );
    }
  }).pipe(withExample),
);

it.effect("logging out ends one session, everywhere", () =>
  Effect.gen(function* () {
    const sessions = yield* Sessions;
    const [here, there] = [yield* logIn(), yield* logIn()];
    yield* sessions.end(here);
    assert.strictEqual(yield* tagOf(sessions.get(here)), "NotLoggedIn");
    yield* sessions.get(there);
    // Twice does no harm.
    yield* sessions.end(here);
  }).pipe(withExample),
);
