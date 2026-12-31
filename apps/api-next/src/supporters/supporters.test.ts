import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import type { Cosmetics, SupportTier } from "@runeprofile/domain/perks";

import { Clans } from "../clans/clans.ts";
import { Profiles } from "../profiles/profiles.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf, insertMember } from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import {
  TIER,
  TestLayer,
  World,
  patreonMember as member,
  whenAsked,
} from "../testing/world.ts";
import { Patreon } from "./patreon.ts";
import { Supporters } from "./supporters.ts";

const NAMES = ["Alice", "Bob", "Carol", "Dan"] as const;
type Name = (typeof NAMES)[number];

const withPlayers = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.forEach(NAMES, (name) => insertMember(name)).pipe(
    Effect.andThen(test),
    Effect.provide(TestLayer),
  );

/** Does it like a request does, with the work after it. */
const askSupporters = <A, E, R>(
  what: (supporters: Supporters["Service"]) => Effect.Effect<A, E, R>,
) =>
  Effect.flatMap(Supporters, (supporters) =>
    Effect.map(asRequest(what(supporters)), ({ answer }) => answer),
  );

const support = (name: Name, columns: object) =>
  insert("supporters", { accountId: accountIdOf(name), ...columns });
const connect = (
  name: Name,
  userId = "u1",
  tier: SupportTier | null = "supporter",
) =>
  askSupporters((supporters) =>
    supporters.connect(accountIdOf(name), { userId, tier }),
  );
const replace = (name: Name, replaced: string, userId = "u1") =>
  askSupporters((supporters) =>
    supporters.replace(accountIdOf(name), userId, replaced),
  );
const disconnect = (name: Name) =>
  askSupporters((supporters) => supporters.disconnect(accountIdOf(name)));
const saveLook = (name: Name, look: Cosmetics) =>
  askSupporters((supporters) => supporters.saveLook(accountIdOf(name), look));
const check = askSupporters((supporters) => supporters.compareWithPatreon);

/** What Patreon sends us. */
const sendEvent = Effect.fnUntraced(function* (type: string, data: object) {
  const patreon = yield* Patreon;
  const event = yield* patreon.readEvent(type, JSON.stringify({ data }));
  return (
    event &&
    (yield* askSupporters((supporters) => supporters.applyEvent(event)))
  );
});

/** Who has a Patreon, and for what. */
const patreons = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{
    readonly username: string;
    readonly patreon: string;
  }>`
    select username, concat_ws(' ', patreon_user_id, patreon_tier) as patreon
    from supporters join accounts on id = account_id
    where patreon_user_id is not null or patreon_tier is not null
  `;
  return Object.fromEntries(rows.map((row) => [row.username, row.patreon]));
});

/** What we heard about ourselves. */
const told = Effect.map(World, ({ news }) =>
  news
    .splice(0)
    .map(({ title, fields }) => [title, ...fields.map(({ value }) => value)]),
);

describe("a look", () => {
  const look = { nameEffect: "ember", panelTheme: "blossom" } as const;

  it.effect("needs support, which a free member doesn't give", () =>
    Effect.gen(function* () {
      assert.strictEqual(
        yield* tagOf(saveLook("Alice", look)),
        "SupportRequired",
      );
      yield* connect("Alice", "u1", null);
      assert.strictEqual(
        yield* tagOf(saveLook("Alice", look)),
        "SupportRequired",
      );
    }).pipe(withPlayers),
  );

  it.effect("shows everywhere until support ends, and is kept", () =>
    Effect.gen(function* () {
      const profiles = yield* Profiles;
      const clans = yield* Clans;
      const supporters = yield* Supporters;
      yield* connect("Alice");
      const saved = yield* saveLook("Alice", look);
      assert.deepStrictEqual(saved, {
        username: "Alice",
        badge: "supporter",
        cosmetics: look,
        patreon: { tier: "supporter", otherProfiles: [] },
      });

      const perks = { badge: "supporter", ...look } as const;
      assert.deepStrictEqual((yield* profiles.get("alice")).perks, perks);
      assert.deepStrictEqual(
        (yield* profiles.search("ali")).map(({ perks }) => perks),
        [perks],
      );
      assert.deepStrictEqual(
        (yield* clans.allMembers("the pax")).map(({ perks }) => perks),
        [perks, null, null, null],
      );

      assert.isTrue(yield* sendEvent("members:update", member("u1", [])));
      assert.isNull((yield* profiles.get("alice")).perks);
      const { badge, cosmetics } = yield* supporters.customization(
        accountIdOf("Alice"),
      );
      assert.deepStrictEqual(
        { badge, cosmetics },
        {
          badge: null,
          cosmetics: look,
        },
      );
    }).pipe(withPlayers),
  );

  it.effect("is for early supporters without Patreon too", () =>
    Effect.gen(function* () {
      yield* support("Alice", { isEarlySupporter: true });
      const { badge, patreon } = yield* saveLook("Alice", look);
      assert.strictEqual(badge, "early-supporter");
      assert.isNull(patreon);

      yield* connect("Alice");
      assert.strictEqual((yield* disconnect("Alice")).badge, "early-supporter");
      assert.deepStrictEqual(yield* patreons, {});
    }).pipe(withPlayers),
  );

  it.effect("isn't there for a profile that is gone", () =>
    Effect.gen(function* () {
      const nobody = accountIdOf("Nobody");
      const patron = { userId: "u1", tier: "clan" } as const;
      assert.deepStrictEqual(
        [
          yield* tagOf(
            askSupporters((supporters) => supporters.customization(nobody)),
          ),
          // Deleted while Patreon was answering.
          yield* tagOf(
            askSupporters((supporters) => supporters.connect(nobody, patron)),
          ),
        ],
        ["AccountNotFound", "AccountNotFound"],
      );
    }).pipe(withPlayers),
  );
});

describe("one Patreon", () => {
  /** Alice and Bob are on it, and Carol has to choose. */
  const fill = Effect.gen(function* () {
    yield* connect("Alice");
    yield* connect("Bob");
    return yield* connect("Carol");
  });

  it.effect("covers two profiles, with the newest tier for both", () =>
    Effect.gen(function* () {
      yield* connect("Alice");
      const { customization, replaceOneOf } = yield* connect(
        "Bob",
        "u1",
        "clan",
      );
      assert.isNull(replaceOneOf);
      assert.deepStrictEqual(customization.patreon, {
        tier: "clan",
        otherProfiles: ["Alice"],
      });
      assert.deepStrictEqual(yield* patreons, {
        Alice: "u1 clan",
        Bob: "u1 clan",
      });

      yield* sendEvent("members:delete", member("u1", [TIER.clan]));
      assert.deepStrictEqual(yield* patreons, { Alice: "u1", Bob: "u1" });
      const world = yield* World;
      world.patreon.pages = [[member("u1", [TIER.supporter])]];
      yield* check;
      assert.deepStrictEqual(yield* patreons, {
        Alice: "u1 supporter",
        Bob: "u1 supporter",
      });
    }).pipe(withPlayers),
  );

  it.effect("asks which one a third replaces, and changes nothing yet", () =>
    Effect.gen(function* () {
      const { customization, replaceOneOf } = yield* fill;
      assert.deepStrictEqual(replaceOneOf, ["Alice", "Bob"]);
      assert.isNull(customization.patreon);
      const before = { Alice: "u1 supporter", Bob: "u1 supporter" };
      assert.deepStrictEqual(yield* patreons, before);

      // Cancelled at Patreon while choosing.
      yield* sendEvent("members:update", member("u1", []));
      const replaced = yield* replace("Carol", "Alice");
      assert.isNull(replaced.replaceOneOf);
      assert.deepStrictEqual(replaced.customization.patreon, {
        tier: null,
        otherProfiles: ["Bob"],
      });
      assert.deepStrictEqual(yield* patreons, { Bob: "u1", Carol: "u1" });
    }).pipe(withPlayers),
  );

  it.effect("only makes room on a profile that it is on", () =>
    Effect.gen(function* () {
      yield* fill;
      yield* connect("Dan", "u2");
      const before = yield* patreons;
      const { replaceOneOf } = yield* replace("Carol", "Dan");
      assert.deepStrictEqual(replaceOneOf, ["Alice", "Bob"]);
      assert.deepStrictEqual(yield* patreons, before);
    }).pipe(withPlayers),
  );

  it.effect("starts over when it was taken off all others meanwhile", () =>
    Effect.gen(function* () {
      yield* fill;
      yield* disconnect("Alice");
      yield* disconnect("Bob");
      assert.strictEqual(
        yield* tagOf(replace("Carol", "Alice")),
        "PatreonStateMismatch",
      );
      assert.deepStrictEqual(yield* patreons, {});
    }).pipe(withPlayers),
  );

  it.effect("replaces nobody when there is room by then", () =>
    Effect.gen(function* () {
      yield* fill;
      yield* disconnect("Alice");
      const { replaceOneOf } = yield* replace("Carol", "Bob");
      assert.isNull(replaceOneOf);
      assert.deepStrictEqual(yield* patreons, {
        Bob: "u1 supporter",
        Carol: "u1 supporter",
      });
    }).pipe(withPlayers),
  );

  it.effect("doesn't count a profile twice", () =>
    Effect.gen(function* () {
      yield* fill;
      assert.isNull((yield* connect("Alice")).replaceOneOf);
    }).pipe(withPlayers),
  );

  it.effect("stays on the other profile when one disconnects", () =>
    Effect.gen(function* () {
      yield* fill;
      yield* disconnect("Bob");
      const { customization } = yield* connect("Carol");
      assert.deepStrictEqual(customization.patreon?.otherProfiles, ["Alice"]);
    }).pipe(withPlayers),
  );

  it.effect("leaves the one that was on the profile before", () =>
    Effect.gen(function* () {
      yield* connect("Alice", "u1");
      yield* connect("Alice", "u2", "clan");
      assert.deepStrictEqual(yield* patreons, { Alice: "u2 clan" });
    }).pipe(withPlayers),
  );
});

describe("an event from Patreon", () => {
  it.effect("starts, changes and ends support", () =>
    Effect.gen(function* () {
      yield* support("Alice", {
        patreonUserId: "u1",
        patreonTier: "supporter",
      });
      yield* support("Bob", { patreonUserId: "u2" });
      yield* sendEvent("members:pledge:create", member("u2", [TIER.clan]));
      // Cancelled, but paid until the end of the month.
      yield* sendEvent("members:pledge:delete", member("u1", [TIER.supporter]));
      assert.deepStrictEqual(yield* patreons, {
        Alice: "u1 supporter",
        Bob: "u2 clan",
      });
      yield* sendEvent("members:delete", member("u1", [TIER.supporter]));
      assert.isFalse(
        yield* sendEvent("members:create", member("u9", [TIER.supporter])),
      );
      assert.deepStrictEqual(yield* patreons, { Alice: "u1", Bob: "u2 clan" });
    }).pipe(withPlayers),
  );

  it.effect("changes nothing the second time", () =>
    Effect.gen(function* () {
      yield* connect("Alice");
      const change = member("u1", [TIER.clan]);
      assert.isTrue(yield* sendEvent("members:update", change));
      assert.isFalse(yield* sendEvent("members:update", change));
      assert.deepStrictEqual(yield* patreons, { Alice: "u1 clan" });
    }).pipe(withPlayers),
  );
});

describe("our Discord hears", () => {
  it.effect("of a new paying member once, without their links", () =>
    Effect.gen(function* () {
      const joined = member("u9", [TIER.clan], {
        full_name: "[Free](https://evil.example)",
        email: "a@b.example",
      });
      yield* sendEvent("members:create", joined);
      yield* sendEvent("members:pledge:create", joined);
      yield* sendEvent("members:update", joined);
      assert.deepStrictEqual(yield* told, [
        [
          "New Patreon member",
          "\\[Free\\]\\(https\\://evil.example\\)",
          "Clan Supporter",
        ],
      ]);
    }).pipe(withPlayers),
  );

  it.effect("of a member without a name or tier", () =>
    Effect.gen(function* () {
      yield* sendEvent("members:pledge:create", member("u8", []));
      const noName = member("u9", [], { full_name: "  " });
      yield* sendEvent("members:pledge:create", noName);
      const hidden = ["New Patreon member", "Hidden", "Not known yet"];
      assert.deepStrictEqual(yield* told, [hidden, hidden]);
    }).pipe(withPlayers),
  );

  it.effect("of a connected profile, but not when connecting it again", () =>
    Effect.gen(function* () {
      const connected = (name: string) => [
        ["Patreon connected to a profile", name, "Supporter"],
      ];
      yield* connect("Alice");
      assert.deepStrictEqual(yield* told, connected("Alice"));
      yield* connect("Alice");
      assert.deepStrictEqual(yield* told, []);
      yield* connect("Bob");
      assert.deepStrictEqual(yield* told, connected("Bob"));

      yield* connect("Carol");
      assert.deepStrictEqual(yield* told, []);
      yield* replace("Carol", "Alice");
      assert.deepStrictEqual(yield* told, connected("Carol"));
    }).pipe(withPlayers),
  );

  it.effect("of nobody who doesn't pay", () =>
    Effect.gen(function* () {
      yield* connect("Alice", "u1", null);
      assert.deepStrictEqual(yield* told, []);
    }).pipe(withPlayers),
  );

  const alice = ["Patreon connected to a profile", "Alice", "Supporter"];
  const newMember = ["New Patreon member", "Zoe", "Supporter"];
  const joins = (since: string | null = "2026-12-01T10:00:00.000+00:00") =>
    sendEvent(
      "members:pledge:create",
      member("u1", [TIER.supporter], {
        full_name: "Zoe",
        pledge_relationship_start: since,
      }),
    );
  const sorted = Effect.map(told, (news) =>
    news.toSorted(([a = ""], [b = ""]) => a.localeCompare(b)),
  );

  it.effect("of a profile that was connected before they paid", () =>
    Effect.gen(function* () {
      yield* connect("Alice", "u1", null);
      yield* Effect.all([joins(), joins(), joins()], {
        concurrency: "unbounded",
      });
      assert.deepStrictEqual(yield* sorted, [newMember, alice]);
      yield* connect("Alice");
      assert.deepStrictEqual(yield* told, []);
    }).pipe(withPlayers),
  );

  it.effect("of it once, also when their support stops for a while", () =>
    Effect.gen(function* () {
      yield* connect("Alice", "u1", null);
      // Other news can be first.
      yield* sendEvent("members:update", member("u1", [TIER.supporter]));
      assert.deepStrictEqual(yield* told, [alice]);
      yield* joins();
      yield* sendEvent("members:update", member("u1", []));
      yield* sendEvent("members:update", member("u1", [TIER.supporter]));
      assert.deepStrictEqual(yield* told, [newMember]);

      yield* disconnect("Alice");
      yield* connect("Alice");
      assert.deepStrictEqual(yield* told, [alice]);
    }).pipe(withPlayers),
  );

  it.effect("of it from the daily check, when Patreon didn't tell us", () =>
    Effect.gen(function* () {
      yield* connect("Alice", "u1", null);
      const world = yield* World;
      world.patreon.pages = [[member("u1", [TIER.supporter])]];
      yield* check;
      assert.deepStrictEqual(yield* told, [alice]);
    }).pipe(withPlayers),
  );

  it.effect("of someone who comes back, but not of events we had", () =>
    Effect.gen(function* () {
      yield* joins();
      yield* told;
      yield* joins();
      // Not everything they send has to say since when.
      yield* joins(null);
      assert.deepStrictEqual(yield* told, []);
      yield* joins("2026-12-09T10:00:00.000+00:00");
      assert.deepStrictEqual(yield* told, [newMember]);
    }).pipe(withPlayers),
  );
});

describe("the daily check", () => {
  const withSupporters = <A, E, R>(test: Effect.Effect<A, E, R>) =>
    support("Alice", { patreonUserId: "u1", patreonTier: "supporter" }).pipe(
      Effect.andThen(support("Bob", { patreonUserId: "u2" })),
      Effect.andThen(test),
      withPlayers,
    );
  const before = { Alice: "u1 supporter", Bob: "u2" };

  it.effect("fixes what is wrong", () =>
    Effect.gen(function* () {
      const world = yield* World;
      world.patreon.pages = [
        [member("u9", [TIER.supporter])],
        [member(null, []), member("u2", [TIER.supporter])],
      ];
      yield* check;
      assert.deepStrictEqual(yield* patreons, {
        Alice: "u1",
        Bob: "u2 supporter",
      });
    }).pipe(withSupporters),
  );

  it.effect("takes nothing away when Patreon fails", () =>
    Effect.gen(function* () {
      const world = yield* World;
      world.patreon.pages = [[], null];
      assert.strictEqual(yield* tagOf(check), "PatreonError");
      assert.deepStrictEqual(yield* patreons, before);
    }).pipe(withSupporters),
  );

  it.effect("leaves someone alone who connects meanwhile", () =>
    Effect.gen(function* () {
      yield* whenAsked(connect("Carol", "u3"));
      yield* check;
      assert.deepStrictEqual(yield* patreons, {
        Alice: "u1",
        Bob: "u2",
        Carol: "u3 supporter",
      });
    }).pipe(withSupporters),
  );

  it.effect("leaves someone alone whose event comes meanwhile", () =>
    Effect.gen(function* () {
      const world = yield* World;
      // From before they went up a tier.
      world.patreon.pages = [[member("u1", [])]];
      yield* whenAsked(sendEvent("members:update", member("u1", [TIER.clan])));
      yield* check;
      assert.deepStrictEqual(yield* patreons, { Alice: "u1 clan", Bob: "u2" });
    }).pipe(withSupporters),
  );
});
