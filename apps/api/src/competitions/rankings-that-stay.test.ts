import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";

import { ClanDecisions } from "../admin/clan-decisions.ts";
import { ClanSyncs } from "../clans/clan-syncs.ts";
import { listOf } from "../testing/clan-lists.ts";
import {
  MEMBERS,
  ban,
  change,
  insertKnown,
  insertPax,
} from "../testing/clans.ts";
import {
  advance,
  insertCompetition,
  insertCompetitor,
  rankingOf,
} from "../testing/competitions.ts";
import { accountIdOf, insertClan, insertMember } from "../testing/rows.ts";
import { TestLayer } from "../testing/world.ts";

const clanName = "The Pax";
const MALLORY = accountIdOf("Mallory");
const EVERYONE = ["Alice", "Mallory", ...MEMBERS, "Shy", "Winner"];

const Live = ClanDecisions.layer.pipe(Layer.provideMerge(TestLayer));

const send = (
  names: ReadonlyArray<string>,
  fields: Parameters<typeof listOf>[1] = {},
) => ClanSyncs.use((syncs) => syncs.send(MALLORY, listOf(names, fields)));
/** Counted from the last one. */
const undoList = (back: number) =>
  ClanSyncs.use((syncs) =>
    Effect.flatMap(syncs.overview(MALLORY), ({ history }) =>
      syncs.undo(MALLORY, history[back]?.id ?? 0),
    ),
  );
const setBlocked = (isBlocked: boolean) =>
  ClanDecisions.use((decisions) =>
    decisions.setBlocked({ clanId: null, clanName, isBlocked }),
  );
const giveTo = Effect.fnUntraced(function* (name: string) {
  const accountId = accountIdOf(name);
  const decisions = yield* ClanDecisions;
  const evidence = yield* decisions.check({ accountId, clanName });
  yield* decisions.give({ accountId, clanName, ownerId: MALLORY, evidence });
});
const takeBack = ClanDecisions.use((decisions) =>
  decisions.takeBack({ clanName, ownerId: MALLORY }),
);

/**
 * Mallory's lists took Cat and Dan off. In the competitions are Cat, who left,
 * and Winner, who has no profile. Shy doesn't share their clan and Fay is
 * banned, so both are hidden.
 */
const insertRankings = Effect.gen(function* () {
  yield* insertPax;
  yield* insertKnown("Mallory", { clanRank: 126 });
  yield* insertMember("Shy", { clanName: null });
  const clanId = yield* insertClan("Mallory");
  yield* send(EVERYONE);
  const syncs = yield* ClanSyncs;
  const { waiting } = yield* syncs.overview(MALLORY);
  yield* syncs.confirm(MALLORY, waiting?.id ?? 0);

  const ids = [
    yield* insertCompetition(clanId, {
      starts: -72,
      ends: -24,
      stage: "ended",
      settledAt: "now",
    }),
    yield* insertCompetition(clanId),
  ];
  for (const id of ids) {
    yield* insertCompetitor(id, "Alice", [[0], [1]]);
    yield* insertCompetitor(id, "Cat", [[0], [2]]);
    yield* insertCompetitor(id, "Winner", [[0], [3]], { hasProfile: false });
    yield* insertCompetitor(id, "Shy", [[0], [8]]);
    yield* insertCompetitor(id, "Fay", [[0], [9]]);
  }
  yield* ban("Fay");
  yield* change("Cat", { clanName: null });
  const names = EVERYONE.filter((name) => name !== "Cat" && name !== "Dan");
  yield* send(names);
  yield* send(names, { ranks: { Bob: 5 } });
  yield* advance;
  return ids;
});

describe("no ranking changes, over or running,", () => {
  it.effect.each([
    ["the last list is undone", undoList(0)],
    ["an older list is undone", undoList(1)],
    ["every list is undone", Effect.andThen(undoList(1), undoList(0))],
    ["an admin takes the clan back", takeBack],
    [
      "that happens after a list was undone",
      Effect.andThen(undoList(1), takeBack),
    ],
    ["an admin gives the clan to someone else", giveTo("Alice")],
    [
      "the clan was blocked for a while",
      Effect.andThen(setBlocked(true), setBlocked(false)),
    ],
    [
      "who sent the lists deletes their profile",
      SqlClient.SqlClient.use(
        (sql) => sql`delete from accounts where id = ${MALLORY}`,
      ),
    ],
  ] as const)("when %s", ([, happens]) =>
    Effect.gen(function* () {
      const ids = yield* insertRankings;
      const rankings = Effect.forEach(ids, rankingOf);
      const before = yield* rankings;
      const top = ["1 Winner 3", "2 Cat 2", "3 Alice 1"];
      assert.deepStrictEqual(before[0], top);
      assert.deepStrictEqual(before[1]?.slice(0, 3), top);
      yield* happens;
      // Says it's in the clan, and no list ever did.
      yield* insertMember("Stranger");
      yield* advance;
      assert.deepStrictEqual(yield* rankings, before);
    }).pipe(Effect.provide(Live)),
  );
});
