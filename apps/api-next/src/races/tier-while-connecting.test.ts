import { assert, describe, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";

import type { PatreonEvent } from "../supporters/patreon.ts";
import { Supporters } from "../supporters/supporters.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf, insertMember } from "../testing/rows.ts";
import {
  TIER,
  TestLayer,
  World,
  makeSlow,
  patreonMember,
  sleep,
} from "../testing/world.ts";

const NAMES = ["Alice", "Bob", "Carol", "Dan"] as const;

const withPlayers = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.forEach(NAMES, (name) => insertMember(name)).pipe(
    Effect.andThen(test),
    Effect.provide(TestLayer),
  );

const askSupporters = <A, E, R>(
  what: (supporters: Supporters["Service"]) => Effect.Effect<A, E, R>,
) =>
  Effect.flatMap(Supporters, (supporters) =>
    Effect.map(asRequest(what(supporters)), ({ answer }) => answer),
  );
const connect = (name: string) =>
  askSupporters((supporters) =>
    supporters.connect(accountIdOf(name), { userId: "u1", tier: "supporter" }),
  );
const applyEvent = (event: Partial<PatreonEvent>) =>
  askSupporters((supporters) =>
    supporters.applyEvent({
      userId: "u1",
      tier: "clan",
      name: null,
      isNew: false,
      memberSince: null,
      ...event,
    }),
  );

const patreons = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{
    readonly username: string;
    readonly tier: string | null;
  }>`
    select username, patreon_tier as tier
    from supporters join accounts on id = account_id
    where patreon_user_id = 'u1' order by username
  `;
  return rows.map(({ username, tier }) => `${username} ${tier}`);
});

it.effect("a Patreon never gets on more than two profiles", () =>
  Effect.gen(function* () {
    yield* makeSlow("supporters");
    const answers = yield* Effect.forEach(NAMES, connect, {
      concurrency: "unbounded",
    });
    assert.lengthOf(yield* patreons, 2);
    assert.lengthOf(
      answers.filter(({ replaceOneOf }) => replaceOneOf === null),
      2,
    );
  }).pipe(withPlayers),
);

// Patreon only tells us once. Heard too early, it would find no profile yet.
describe("a new tier isn't lost while a profile", () => {
  it.effect("is being connected", () =>
    Effect.gen(function* () {
      yield* makeSlow("supporters");
      const connecting = yield* Effect.forkChild(connect("Alice"));
      yield* sleep(200);
      assert.isTrue(yield* applyEvent({ tier: "clan" }));
      yield* Fiber.join(connecting);
      assert.deepStrictEqual(yield* patreons, ["Alice clan"]);
    }).pipe(withPlayers),
  );

  it.effect("replaces another one", () =>
    Effect.gen(function* () {
      yield* connect("Alice");
      yield* connect("Bob");
      yield* makeSlow("supporters");
      const replacing = yield* Effect.forkChild(
        askSupporters((supporters) =>
          supporters.replace(accountIdOf("Carol"), "u1", "Alice"),
        ),
      );
      yield* sleep(200);
      yield* applyEvent({ tier: "clan" });
      yield* Fiber.join(replacing);
      assert.deepStrictEqual(yield* patreons, ["Bob clan", "Carol clan"]);
    }).pipe(withPlayers),
  );
});

it.effect("the daily check doesn't undo who connects during it", () =>
  Effect.gen(function* () {
    const world = yield* World;
    yield* insert("supporters", {
      accountId: accountIdOf("Bob"),
      patreonUserId: "u1",
    });
    world.patreon.pages = [[patreonMember("u1", [TIER.clan])]];
    yield* makeSlow("supporters");
    const connecting = yield* Effect.forkChild(connect("Alice"));
    yield* sleep(200);
    yield* askSupporters((supporters) => supporters.compareWithPatreon);
    yield* Fiber.join(connecting);
    // Who logs in at Patreon has the newest there is. The next check decides.
    assert.deepStrictEqual(yield* patreons, [
      "Alice supporter",
      "Bob supporter",
    ]);
    yield* askSupporters((supporters) => supporters.compareWithPatreon);
    assert.deepStrictEqual(yield* patreons, ["Alice clan", "Bob clan"]);
  }).pipe(withPlayers),
);

it.effect("the same event twice at once changes it once", () =>
  Effect.gen(function* () {
    yield* connect("Alice");
    const changed = yield* Effect.all(
      [applyEvent({}), applyEvent({}), applyEvent({})],
      {
        concurrency: "unbounded",
      },
    );
    assert.lengthOf(changed.filter(Boolean), 1);
    assert.deepStrictEqual(yield* patreons, ["Alice clan"]);
  }).pipe(withPlayers),
);
