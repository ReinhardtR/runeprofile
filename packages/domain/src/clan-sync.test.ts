import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";

import { AccountId } from "./account.ts";
import type { RosterMember } from "./clan-roster.ts";
import {
  type ClanChange,
  type ClanFields,
  type RosterProfile,
  isDrastic,
  isOnRoster,
  isValidRoster,
  leaversIn,
  namedMembers,
  planSync,
  planUndo,
} from "./clan-sync.ts";
import { CLAN_OWNER_RANK } from "./clan.ts";

const TITLES = {
  1: { icon: 10, title: "Member" },
  5: { icon: 50, title: "Captain" },
  126: { icon: 126, title: "Owner" },
};
const idOf = (name: string) => AccountId.make(name.padEnd(28, "0"));
const member = (
  name: string,
  rank = 1,
  joinedOn: string | null = null,
): RosterMember => ({ name, rank, joinedOn });
const clanOf = (rank: 1 | 5 | 126): ClanFields => ({
  clanName: "The Pax",
  rank,
  ...TITLES[rank],
});
const profile = (
  username: string,
  columns: Partial<RosterProfile> = {},
): RosterProfile => ({
  accountId: idOf(username),
  username,
  pendingUsername: null,
  syncedAt: "1",
  clan: clanOf(1),
  joinedOn: null,
  hasSyncedSince: false,
  isNameTaken: false,
  ...columns,
});
const plan = (
  members: ReadonlyArray<RosterMember>,
  profiles: ReadonlyArray<RosterProfile>,
  ownerId: AccountId | null = null,
) => {
  const { changes, renamed } = planSync(
    { members, titles: TITLES },
    profiles,
    ownerId,
  );
  const names = (ids: ReadonlyArray<AccountId>) =>
    ids.map((id) => id.replace(/0+$/, ""));
  const isLeaver = new Set(leaversIn(changes));
  return {
    leavers: names([...isLeaver].map(({ accountId }) => accountId)),
    ranks: Object.fromEntries(
      changes
        .filter((change) => !isLeaver.has(change))
        .map(({ accountId, after }) => [
          names([accountId])[0],
          `${after?.rank} ${after?.icon} ${after?.title}`,
        ]),
    ),
    renamed: names(renamed),
  };
};
const NOTHING = { leavers: [], ranks: {}, renamed: [] };

describe("a list of members", () => {
  it("removes who isn't on it, and gives the others their rank", () => {
    assert.deepStrictEqual(
      plan(
        [member("alice"), member("bob", 5)],
        [profile("alice"), profile("bob"), profile("cat")],
      ),
      { ...NOTHING, leavers: ["cat"], ranks: { bob: "5 50 Captain" } },
    );
  });

  it("knows people by every way to write their name", () => {
    const players = [
      profile("a_b"),
      profile("player 123", { pendingUsername: "Real-Name" }),
    ];
    assert.deepStrictEqual(
      plan([member("A\u00a0B"), member("real name")], players),
      NOTHING,
    );
  });

  it("goes by the name in the game when someone else has the other one", () => {
    const players = [profile("bob", { pendingUsername: "cat" })];
    assert.deepStrictEqual(plan([member("bob", 5), member("cat")], players), {
      ...NOTHING,
    });
  });

  it("keeps who probably has another name now", () => {
    const old = profile("old", { joinedOn: "2026-01-02" });
    const fresh = member("new", 1, "2026-01-02");
    assert.deepStrictEqual(plan([fresh], [old]), {
      ...NOTHING,
      renamed: ["old"],
    });
    // Not when it can be one of two.
    for (const [members, players] of [
      [[fresh, member("newer", 1, "2026-01-02")], [old]],
      [[fresh], [old, profile("other", { joinedOn: "2026-01-02" })]],
      [[member("new", 1, "2026-01-03")], [old]],
      [[member("new")], [profile("old")]],
    ] as const) {
      const { leavers, renamed } = plan(members, players);
      assert.lengthOf(leavers, players.length);
      assert.isEmpty(renamed);
    }
    // Someone with the same day who is on the list doesn't matter.
    assert.deepStrictEqual(
      plan(
        [fresh, member("alice", 1, "2026-01-02")],
        [old, profile("alice", { joinedOn: "2026-01-02" })],
      ).renamed,
      ["old"],
    );
  });

  it("doesn't know better than a sync after it", () => {
    const hasSyncedSince = true;
    assert.deepStrictEqual(
      plan(
        [member("bob", 5)],
        [
          profile("bob", { hasSyncedSince }),
          profile("cat", { hasSyncedSince }),
        ],
      ),
      NOTHING,
    );
  });

  it("leaves a rank that it has no title for", () => {
    assert.deepStrictEqual(plan([member("bob", 7)], [profile("bob")]), NOTHING);
    const titles = { 1: { icon: 10, title: "" }, 5: { icon: 50, title: "" } };
    const members = [member("bob", 5), member("cat")];
    const profiles = [profile("bob"), profile("cat")];
    assert.isEmpty(planSync({ members, titles }, profiles, null).changes);
  });

  it("leaves the rank of whose name can be someone else's now", () => {
    const captain = (joinedOn: string | null = null) =>
      member("bob", 5, joinedOn);
    const bob = (columns: Partial<RosterProfile> = {}) => [
      profile("bob", columns),
    ];
    const promoted = { ...NOTHING, ranks: { bob: "5 50 Captain" } };
    for (const [list, players] of [
      [captain("2026-01-02"), bob({ joinedOn: "2026-01-03" })],
      [captain(), bob({ isNameTaken: true })],
      [captain(), bob({ pendingUsername: "rob" })],
    ] as const) {
      assert.deepStrictEqual(plan([list], players), NOTHING);
    }
    for (const [list, players] of [
      [captain("2026-01-02"), bob({ joinedOn: "2026-01-02" })],
      [captain(), bob({ joinedOn: "2026-01-02" })],
      [captain("2026-01-02"), bob()],
    ] as const) {
      assert.deepStrictEqual(plan([list], players), promoted);
    }
    // That someone else waits for this name, and gets what the list says.
    const waits = profile("player 1", { pendingUsername: "Bob" });
    assert.deepStrictEqual(
      plan([captain()], [...bob({ isNameTaken: true }), waits]),
      { ...NOTHING, ranks: { "player 1": "5 50 Captain" } },
    );
  });

  it("skips who has no name in the game, unless the day tells who it is", () => {
    const nameless = member("#Player1234", 5, "2026-01-02");
    const old = profile("old", { joinedOn: "2026-01-02" });
    assert.deepStrictEqual(
      plan([member("alice"), nameless], [profile("alice"), old]),
      { ...NOTHING, renamed: ["old"] },
    );
    assert.deepStrictEqual(
      plan([member("alice"), nameless], [profile("alice"), profile("old")]),
      { ...NOTHING, leavers: ["old"] },
    );
    assert.deepStrictEqual(namedMembers([member("alice"), nameless]), [
      member("alice"),
    ]);
  });

  it("can't take the clan from its owner, or give it to someone", () => {
    const players = [
      profile("alice", { clan: clanOf(126) }),
      profile("bob"),
      profile("mallory", { clan: clanOf(126) }),
    ];
    const members = [member("alice"), member("bob", 126), member("mallory", 5)];
    assert.deepStrictEqual(plan(members, players, idOf("alice")), {
      ...NOTHING,
      ranks: { mallory: "5 50 Captain" },
    });
    assert.deepStrictEqual(
      plan([member("bob")], players, idOf("alice")).leavers,
      ["mallory"],
    );
  });

  it("is refused when it can't be one", () => {
    const isValid = (...names: ReadonlyArray<string>) =>
      isValidRoster({
        members: names.map((name) => member(name)),
        titles: TITLES,
      });
    const many = (length: number) =>
      Array.from({ length }, (_, n) => `Player ${n}`);
    assert.isTrue(isValid("Alice", "B_o-b 1", "a\u00a0b"));
    assert.isTrue(isValid(...many(1000)));
    assert.isFalse(isValid(...many(1001)));
    assert.isFalse(isValid());
    assert.isFalse(isValid("Alice", "ALICE"));
    assert.isFalse(isValid("a b", "a_b"));
    assert.isTrue(isValid("Alice", "#Player1234", "#Player1234"));
    assert.isFalse(isValid("#Player1234"));
    for (const name of ["", " ", "_", "thirteen char", "<b>", "Zé", "a\nb"]) {
      assert.isFalse(isValid("Alice", name), name);
    }
  });

  it("has someone by either of their names", () => {
    const roster = { members: [member("a b")], titles: TITLES };
    const isOn = (username: string, pendingUsername: string | null = null) =>
      isOnRoster(roster, { username, pendingUsername });
    assert.isTrue(isOn("A_b"));
    assert.isTrue(isOn("player 1", "a-b"));
    assert.isFalse(isOn("c"));
  });
});

describe("a list that would remove many", () => {
  const isDrasticFor = (leavers: number, profiles: number) =>
    isDrastic(
      Array.from({ length: leavers }, (_, n) => ({
        accountId: idOf(String(n)),
        syncedAt: "1",
        before: clanOf(1),
        after: null,
      })),
      profiles,
    );

  it("is one with more than 10 people and more than a fifth", () => {
    assert.isTrue(isDrasticFor(11, 54));
    assert.isFalse(isDrasticFor(11, 55));
    assert.isFalse(isDrasticFor(10, 10));
  });
});

/** Few of each, so they often are the same. */
const Name = Schema.Literals(["a", "b", "c d", "c_d", "e", "f", "g"]);
const Day = Schema.NullOr(Schema.Literals(["2026-01-01", "2026-01-02"]));
const Rank = Schema.Literals([1, 5, 126]);
const Members = Schema.Array(
  Schema.Struct({
    name: Name,
    rank: Schema.Literals([1, 5, 7, 126]),
    joinedOn: Day,
  }),
).check(Schema.isMaxLength(6));
const Profiles = Schema.Array(
  Schema.Struct({
    username: Name,
    pendingUsername: Schema.NullOr(Name),
    rank: Rank,
    joinedOn: Day,
    hasSyncedSince: Schema.Boolean,
    isNameTaken: Schema.Boolean,
  }),
).check(Schema.isMaxLength(7));

const toProfiles = (rows: typeof Profiles.Type): ReadonlyArray<RosterProfile> =>
  rows.map(({ rank, ...row }, n) => ({
    ...row,
    accountId: idOf(String(n + 1)),
    syncedAt: String(n),
    clan: clanOf(rank),
  }));
const OWNER = idOf("1");

type State = Omit<RosterProfile, "clan"> & { readonly clan: ClanFields | null };
const applied = (
  profiles: ReadonlyArray<State>,
  changes: ReadonlyArray<ClanChange>,
): ReadonlyArray<State> =>
  profiles.map((one) => {
    const change = changes.find(({ accountId }) => accountId === one.accountId);
    return change ? { ...one, clan: change.after } : one;
  });
const undone = (
  profiles: ReadonlyArray<State>,
  changes: ReadonlyArray<ClanChange>,
): ReadonlyArray<State> => {
  const back = planUndo("The Pax", changes, profiles);
  return profiles.map((one) => ({
    ...one,
    clan:
      back.find(({ accountId }) => accountId === one.accountId)?.clan ??
      one.clan,
  }));
};
const includes = (all: ReadonlyArray<number>, n: number) => all.includes(n);
const isInClan = (one: State): one is RosterProfile => one.clan !== null;

describe("any list", () => {
  it.prop(
    "only changes who was in the clan, each once, and never the owner",
    { members: Members, rows: Profiles },
    ({ members, rows }) => {
      const profiles = toProfiles(rows);
      const { changes } = planSync(
        { members, titles: TITLES },
        profiles,
        OWNER,
      );
      const ids = changes.map(({ accountId }) => accountId);
      assert.strictEqual(new Set(ids).size, ids.length);
      assert.notInclude(ids, OWNER);
      const after = applied(profiles, changes);
      assert.isTrue(
        after.every(({ clan }) => clan === null || clan.clanName === "The Pax"),
      );
      for (const [n, { clan }] of after.entries()) {
        const before = profiles[n]?.clan.rank;
        if (before !== CLAN_OWNER_RANK) {
          assert.notStrictEqual(clan?.rank, CLAN_OWNER_RANK);
        }
      }
    },
  );

  it.prop(
    "changes nothing the second time",
    { members: Members, rows: Profiles },
    ({ members, rows }) => {
      const roster = { members, titles: TITLES };
      const profiles = toProfiles(rows);
      const { changes } = planSync(roster, profiles, OWNER);
      const after = applied(profiles, changes).filter(isInClan);
      assert.isEmpty(planSync(roster, after, OWNER).changes);
    },
  );

  it.prop(
    "can be undone, but not for who did something since",
    {
      members: Members,
      rows: Profiles,
      since: Schema.Array(Schema.Literals([0, 1, 2, 3])),
    },
    ({ members, rows, since }) => {
      const profiles = toProfiles(rows);
      const { changes } = planSync(
        { members, titles: TITLES },
        profiles,
        OWNER,
      );
      const after = applied(profiles, changes);
      assert.deepStrictEqual(undone(after, changes), profiles);
      assert.deepStrictEqual(undone(undone(after, changes), changes), profiles);

      const later = after.map((one, n) =>
        includes(since, n)
          ? { ...one, syncedAt: "later", clan: { ...clanOf(5), clanName: "B" } }
          : one,
      );
      for (const [n, one] of undone(later, changes).entries()) {
        assert.deepStrictEqual(
          one,
          includes(since, n) ? later[n] : profiles[n],
        );
      }
    },
  );
});
