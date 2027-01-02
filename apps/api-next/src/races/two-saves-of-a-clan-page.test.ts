import { assert, it } from "@effect/vitest";
import { Effect, Exit, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";

import { ClanPages } from "../clans/clan-pages.ts";
import { Players } from "../players/players.ts";
import { jpeg, png } from "../testing/images.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf, insertClan, insertMember } from "../testing/rows.ts";
import { TestLayer, World, makeSlow, sleep } from "../testing/world.ts";

/** Two owners with one Patreon, which covers the page of one clan. */
const withOwners = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.forEach(["First", "Second"], (name) =>
    insertMember(name, { clanName: `Clan ${name}`, clanRank: 126 }).pipe(
      Effect.andThen(
        insert("supporters", {
          accountId: accountIdOf(name),
          patreonUserId: "u1",
          patreonTier: "clan",
        }),
      ),
      Effect.andThen(insertClan(name, `Clan ${name}`)),
    ),
  ).pipe(
    Effect.andThen(makeSlow("clan_looks")),
    Effect.andThen(test),
    Effect.provide(TestLayer),
  );

const savePage = Effect.fnUntraced(function* (name: string) {
  const pages = yield* ClanPages;
  yield* asRequest(
    pages.save(accountIdOf(name), {
      links: {},
      logo: png(),
      banner: jpeg(),
      moves: false,
    }),
  );
});

/** Every image that a page has, as the key of its file. */
const images = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly logo: string; readonly banner: string }>`
    select logo, banner from clan_looks
  `;
  return rows.flatMap(({ logo, banner }) => [
    `clan-images/${logo}`,
    `clan-images/${banner}`,
  ]);
});

const assertNothingLeft = Effect.gen(function* () {
  const { files } = yield* World;
  assert.sameMembers([...files.keys()], yield* images);
});

it.effect("two saves of one page leave no images, and tell us once", () =>
  Effect.gen(function* () {
    const { news } = yield* World;
    yield* Effect.all(
      [savePage("First"), savePage("First"), savePage("First")],
      {
        concurrency: "unbounded",
      },
    );
    assert.lengthOf(yield* images, 2);
    yield* assertNothingLeft;
    assert.lengthOf(news, 1);
  }).pipe(withOwners),
);

it.effect("one Patreon can't get a page for two clans", () =>
  Effect.gen(function* () {
    const exits = yield* Effect.all(
      [Effect.exit(savePage("First")), Effect.exit(savePage("Second"))],
      { concurrency: "unbounded" },
    );
    assert.lengthOf(exits.filter(Exit.isSuccess), 1);
    assert.lengthOf(yield* images, 2);
    yield* assertNothingLeft;
  }).pipe(withOwners),
);

it.effect(
  "a profile that is removed during a save leaves no images behind",
  () =>
    Effect.gen(function* () {
      const players = yield* Players;
      const saving = yield* Effect.forkChild(Effect.exit(savePage("First")));
      yield* sleep(200);
      yield* asRequest(players.remove(accountIdOf("First")));
      yield* Fiber.join(saving);
      yield* assertNothingLeft;
    }).pipe(withOwners),
);

it.effect("who gives up while a page is being saved keeps its images", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`drop trigger slow on clan_looks`;
    // Once all else is done.
    yield* sql`
      create constraint trigger slow after insert on clan_looks
      deferrable initially deferred for each row execute function slow()
    `;
    const saving = yield* Effect.forkChild(savePage("First"));
    yield* sleep(300);
    yield* Fiber.interrupt(saving);
    assert.lengthOf(yield* images, 2);
    yield* assertNothingLeft;
  }).pipe(withOwners),
);

it.effect("someone who loses the clan during a save doesn't change it", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const leaving = yield* sql`
      update accounts set clan_rank = 1 where id = ${accountIdOf("First")}
    `.pipe(Effect.andThen(sleep(500)), sql.withTransaction, Effect.forkChild);
    yield* sleep(100);
    const { _tag } = yield* Effect.flip(savePage("First"));
    yield* Fiber.join(leaving);
    assert.strictEqual(_tag, "NotClanEditor");
    yield* assertNothingLeft;
  }).pipe(withOwners),
);
