import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { listOf } from "../testing/clan-lists.ts";
import { ban, change, insertKnown, insertPax } from "../testing/clans.ts";
import { accountIdOf, insertClan, insertMember } from "../testing/rows.ts";
import { TestLayer } from "../testing/world.ts";
import { ClanRosters } from "./clan-rosters.ts";
import { ClanSyncs } from "./clan-syncs.ts";

const MEMBERS = ["Alice", "Bob", "Cat", "Dan", "Eve", "Fay"];

/** Alice owns The Pax, where all six have a profile. */
const withClan = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    yield* insertPax;
    yield* insertClan("Alice");
    return yield* test;
  }).pipe(Effect.provide(TestLayer));

const alice = accountIdOf("Alice");
const send = (
  names: ReadonlyArray<string>,
  fields?: Parameters<typeof listOf>[1],
) => ClanSyncs.use((syncs) => syncs.send(alice, listOf(names, fields)));
/** A list that someone said yes to. */
const apply = Effect.fnUntraced(function* (...args: Parameters<typeof send>) {
  const syncs = yield* ClanSyncs;
  yield* send(...args);
  const { waiting } = yield* syncs.overview(alice);
  if (waiting) yield* syncs.confirm(alice, waiting.id);
});
const shown = (clanName = "the pax") =>
  ClanRosters.use((rosters) => rosters.newcomers(clanName));
const names = Effect.map(shown(), ({ members }) =>
  members.map(({ name }) => name),
);

describe("the members of a clan without a profile", () => {
  it.effect("show with their rank, highest first", () =>
    Effect.gen(function* () {
      yield* apply([...MEMBERS, "zoe", "Newcomer", "Ex Captain", "Odd Rank"], {
        ranks: { "Ex Captain": 5, "Odd Rank": 0 },
      });
      const { takenAt, members } = yield* shown();
      assert.match(takenAt ?? "", /^\d{4}-\d\d-\d\dT.*Z$/);
      assert.deepStrictEqual(members, [
        { name: "Ex Captain", icon: 50, title: "Captain" },
        { name: "Newcomer", icon: 1, title: "Member" },
        { name: "zoe", icon: 1, title: "Member" },
        { name: "Odd Rank", icon: null, title: null },
      ]);
    }).pipe(withClan),
  );

  it.effect("come from the last list that was used, not one that waits", () =>
    Effect.gen(function* () {
      const nothing = { takenAt: null, members: [] };
      assert.deepStrictEqual(yield* shown(), nothing);
      const withoutFay = [...MEMBERS.slice(0, 5), "Newcomer"];
      yield* send(withoutFay);
      assert.deepStrictEqual(yield* shown(), nothing);

      yield* apply(withoutFay);
      assert.deepStrictEqual(yield* names, ["Newcomer"]);

      const sql = yield* SqlClient.SqlClient;
      yield* sql`
        insert into clan_syncs
          (clan_id, status, changes, members, titles, started_by, taken_at)
        select clan_id, 'waiting', '[]',
          '[{"name": "Someone Else", "rank": 1, "joinedOn": null}]',
          titles, sent_by, now()
        from clan_rosters
      `;
      assert.deepStrictEqual(yield* names, ["Newcomer"]);

      const syncs = yield* ClanSyncs;
      const { history } = yield* syncs.overview(alice);
      yield* syncs.undo(alice, history[0]?.id ?? 0);
      assert.deepStrictEqual(yield* shown(), nothing);
    }).pipe(withClan),
  );

  it.effect("leave out everyone with a profile, and don't hint at them", () =>
    Effect.gen(function* () {
      yield* insertMember("Elsewhere", { clanName: "Other" });
      yield* insertKnown("Hides Clan", {
        clanName: null,
        clanRank: null,
        clanIcon: null,
        clanTitle: null,
      });
      yield* insertKnown("No Rank Yet", { clanRank: null });
      yield* insertKnown("Old Name", { pendingUsername: "New Name" });
      yield* insertKnown("Cheater");
      yield* ban("Cheater");
      // Banned, and their profile is gone.
      yield* ban("Long Gone");
      yield* apply([...MEMBERS, "Newcomer"]);
      const without = yield* shown();

      yield* apply([
        ...MEMBERS,
        "Newcomer",
        "elsewhere",
        "Hides_Clan",
        "no\u00a0rank-yet",
        "New Name",
        "CHEATER",
        "Long Gone",
      ]);
      const withThem = yield* shown();
      assert.deepStrictEqual(
        { ...withThem, takenAt: null },
        { ...without, takenAt: null },
      );
    }).pipe(withClan),
  );

  it.effect("leave out who has a profile with odd gaps in their name", () =>
    Effect.gen(function* () {
      const odd = ["-Starts", "Ends_", "a_b-c d-e"];
      for (const name of odd) yield* insertKnown(name, { clanName: null });
      yield* insertKnown("Waits", { pendingUsername: "_In Game" });
      yield* insertKnown("Cheater-");
      yield* ban("Cheater-");
      yield* apply([...MEMBERS, ...odd, "_in\u00a0game", "cheater-", "-New"]);
      assert.deepStrictEqual(yield* names, ["-New"]);
    }).pipe(withClan),
  );

  it.effect("are gone once they have a profile, or wait for that name", () =>
    Effect.gen(function* () {
      yield* apply([...MEMBERS, "Newcomer", "New Name"]);
      assert.deepStrictEqual(yield* names, ["New Name", "Newcomer"]);
      yield* insertKnown("newcomer", { clanName: null });
      assert.deepStrictEqual(yield* names, ["New Name"]);
      yield* change("Fay", { pendingUsername: "new name" });
      assert.deepStrictEqual(yield* names, []);
    }).pipe(withClan),
  );

  it.effect("don't show for a clan that we blocked", () =>
    Effect.gen(function* () {
      yield* apply([...MEMBERS, "Newcomer"]);
      const sql = yield* SqlClient.SqlClient;
      yield* sql`update clans set blocked_at = now()`;
      assert.deepStrictEqual(yield* names, []);
    }).pipe(withClan),
  );
});
