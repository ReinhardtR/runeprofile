import { assert, describe, it } from "@effect/vitest";
import { Effect, Option, Struct } from "effect";
import { SqlClient, type SqlError } from "effect/sql";

import { insert } from "@runeprofile/database/testing";

import { CompetitionEditor } from "../competitions/competition-editor.ts";
import { Competitions } from "../competitions/competitions.ts";
import * as DiscordSql from "../discord/discord-sql.ts";
import * as Watch from "../discord/watch.ts";
import {
  MEMBERS,
  change,
  insertKnown,
  insertPax,
  says,
} from "../testing/clans.ts";
import {
  clanNames,
  contentOf,
  fillClan,
  insertOthers,
} from "../testing/filled-clan.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf } from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { TestLayer, World } from "../testing/world.ts";
import { ClanAccess } from "./clan-access.ts";
import { ClanClaims } from "./clan-claims.ts";
import { ClanPages } from "./clan-pages.ts";
import { ClanReports } from "./clan-reports.ts";
import { ClanRosters } from "./clan-rosters.ts";
import { ClanStaff } from "./clan-staff.ts";
import { ClanSyncs } from "./clan-syncs.ts";
import { Clans } from "./clans.ts";

const JOINED = "2024-03-09";
const ALICES = ["Alice", ...MEMBERS];
const ZEDS = ["Zed", "Zed 1", "Zed 2", "Zed 3", "Zed 4", "Zed 5"];

/** What happens after a sync. */
const sync = Effect.fnUntraced(function* (
  name: string,
  clanName: string,
  { owner = "Alice", joinedOn = JOINED } = {},
) {
  yield* change(name, { clanName });
  const reports = yield* ClanReports;
  yield* asRequest(
    reports.save(accountIdOf(name), { name: clanName, joinedOn, owner }),
  );
});
const syncAll = (
  names: ReadonlyArray<string>,
  clanName: string,
  owner = "Alice",
) =>
  Effect.forEach(names, (name) => sync(name, clanName, { owner }), {
    discard: true,
  });
const claim = (name: string) =>
  ClanClaims.use((claims) => asRequest(claims.claim(accountIdOf(name))));
const managementOf = (name: string) =>
  ClanStaff.use((staff) => staff.management(accountIdOf(name)));
const roleOf = (name: string) =>
  ClanAccess.use((access) =>
    Effect.map(access.find(accountIdOf(name)), (found) =>
      Option.match(found, {
        onNone: () => null,
        onSome: ({ clanId, role }) => `${role} of ${clanId}`,
      }),
    ),
  );

/**
 * The clan of Alice is called The Pox in the game now. Here that is the clan of
 * Zed, who isn't in it anymore, and nobody else is.
 */
const withBoth = <A, E, R>(
  test: (ids: {
    readonly pax: Effect.Success<ReturnType<typeof fillClan>>;
    readonly pox: Effect.Success<ReturnType<typeof fillClan>>;
  }) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    yield* insertPax;
    for (const name of ALICES) {
      yield* says(name, "Alice", { joinedOn: JOINED });
    }
    yield* insertKnown("Zed", { clanName: "The Pox", clanRank: 126 });
    yield* says("Zed", "Zed", {
      clanName: "The Pox",
      joinedOn: JOINED,
      daysAgo: 40,
    });
    yield* insertOthers(["Yan"], "The Pox");
    const pax = yield* fillClan("The Pax", { owner: "Alice", staff: "Bob" });
    const pox = yield* fillClan("The Pox", { owner: "Zed", staff: "Yan" });
    yield* change("Zed", { clanRank: 1, days: 40 });
    yield* change("Yan", { days: 40 });
    return yield* test({ pax, pox });
  }).pipe(Effect.provide(TestLayer));

describe("a clan with the name of another one here", () => {
  it.effect("gets it once nobody has that one, which keeps the rest", () =>
    withBoth(
      Effect.fnUntraced(function* ({ pax, pox }) {
        const both = Effect.all([contentOf(pax.clanId), contentOf(pox.clanId)]);
        const before = yield* both;
        yield* syncAll(ALICES.slice(0, -1), "The Pox");
        assert.deepStrictEqual(yield* clanNames, ["The Pax", "The Pox"]);
        yield* syncAll(ALICES.slice(-1), "The Pox");

        assert.deepStrictEqual(yield* clanNames, ["The Pox", "The Pox (lost)"]);
        assert.deepStrictEqual(yield* both, before);
        assert.strictEqual(yield* roleOf("Alice"), `owner of ${pax.clanId}`);
        assert.strictEqual(yield* roleOf("Bob"), `staff of ${pax.clanId}`);

        const clans = yield* Clans;
        const competitions = yield* Competitions;
        const rosters = yield* ClanRosters;
        assert.deepStrictEqual((yield* clans.page("The Pox"))?.links, {
          website: "https://bob.com/",
        });
        assert.isNull(yield* clans.page("The Pax"));
        const shown = yield* competitions.list("the pox", {
          direction: "next",
          limit: 10,
        });
        assert.deepStrictEqual(
          [...shown.open, ...shown.ended].map(({ id }) => id),
          [pax.competitionId],
        );
        assert.strictEqual(
          yield* tagOf(
            competitions.get(pox.competitionId, {
              direction: "next",
              limit: 10,
            }),
          ),
          "CompetitionNotFound",
        );
        assert.deepStrictEqual(
          (yield* rosters.newcomers("The Pox")).members.map(({ name }) => name),
          [`Friend ${pax.clanId}`],
        );
      }),
    ),
  );

  it.effect("is the one that Discord channels hear of by that name", () =>
    withBoth(
      Effect.fnUntraced(function* () {
        const watch = yield* Watch.make;
        const discord = yield* DiscordSql.make;
        const say = (channel: string, name: string, clan = "") =>
          watch.replyTo({ group: "clan", name, channel, options: { clan } });
        const channelsOf = (name: string, clan: string) =>
          Effect.map(
            discord.findWatchers({ accountId: accountIdOf(name), clan }),
            (found) => found.map(({ channel }) => channel).toSorted(),
          );
        const watching = (clan: string) =>
          `You're watching the following clans:\n${clan}`;
        yield* say("of-pax", "add", "The Pax");
        yield* say("of-pox", "add", "The Pox");
        yield* change("Zed", { clanName: "Other" });
        yield* syncAll(ALICES, "The Pox");
        assert.deepStrictEqual(yield* clanNames, ["The Pox", "The Pox (lost)"]);

        for (const channel of ["of-pax", "of-pox"]) {
          assert.strictEqual(yield* say(channel, "list"), watching("the pox"));
        }
        assert.deepStrictEqual(yield* watch.suggest("clan", "the", {}), [
          { name: "The Pox", value: "The Pox" },
        ]);
        assert.deepStrictEqual(yield* channelsOf("Alice", "The Pox"), [
          "of-pax",
          "of-pox",
        ]);
        assert.isEmpty(yield* channelsOf("Zed", "Other"));

        yield* say("of-pox", "remove", "The Pox");
        yield* say("of-pox", "add", "Other");
        assert.deepStrictEqual(yield* channelsOf("Alice", "The Pox"), [
          "of-pax",
        ]);
        assert.deepStrictEqual(yield* channelsOf("Zed", "Other"), ["of-pox"]);
      }),
    ),
  );

  it.effect.each<
    readonly [
      string,
      (sql: SqlClient.SqlClient) => Effect.Effect<unknown, SqlError.SqlError>,
      { readonly renamedFrom?: null }?,
    ]
  >([
    [
      "its owner is still there",
      (sql) => sql`update accounts set clan_rank = 126 where username = 'Zed'`,
    ],
    [
      "we blocked that one",
      (sql) => sql`update clans set blocked_at = now() where name = 'The Pox'`,
    ],
    [
      "we blocked theirs",
      (sql) => sql`update clans set blocked_at = now() where name = 'The Pax'`,
      { renamedFrom: null },
    ],
    [
      "someone there doesn't say who owns it",
      (sql) =>
        sql`update accounts set updated_at = now() where username = 'Yan'`,
    ],
    [
      "someone there says that Zed owns it",
      (sql) =>
        sql.batch([
          sql`update accounts set updated_at = now() where username = 'Yan'`,
          sql`
            insert into clan_reports (account_id, clan_name, owner_name)
            values (${accountIdOf("Yan")}, 'the pox', 'Zed')
          `,
        ]),
    ],
    [
      "someone who a list took off says so",
      (sql) =>
        sql.batch([
          sql`
            update accounts set updated_at = now(), clan_name = null
            where username = 'Yan'
          `,
          sql`
            insert into clan_reports (account_id, clan_name, owner_name)
            values (${accountIdOf("Yan")}, 'the pox', 'Zed')
          `,
        ]),
    ],
  ])("waits for us when %s, and changes nothing", ([, happens, more]) =>
    withBoth(
      Effect.fnUntraced(function* ({ pax, pox }) {
        const sql = yield* SqlClient.SqlClient;
        const { news } = yield* World;
        yield* happens(sql);
        const both = Effect.map(
          Effect.all([contentOf(pax.clanId), contentOf(pox.clanId)]),
          (contents) => contents.map(Struct.omit(["claims"])),
        );
        const before = yield* both;
        yield* syncAll(ALICES, "The Pox");
        yield* claim("Alice");
        yield* claim("Alice");

        assert.deepStrictEqual(yield* clanNames, ["The Pax", "The Pox"]);
        assert.deepStrictEqual(yield* both, before);
        assert.deepStrictEqual(yield* managementOf("Alice"), {
          role: null,
          isBlocked: false,
          canClaim: false,
          renamedFrom: "The Pax",
          claim: "pending",
          isNameInUse: true,
          staff: [],
          ...more,
        });
        for (const name of ["Alice", "Bob"]) {
          assert.isNull(yield* roleOf(name));
        }
        assert.deepStrictEqual(
          news.map(({ fields }) => fields.map(({ value }) => value)),
          [["The Pox", "Alice"]],
        );
      }),
    ),
  );

  it.effect("waits for us when they can't tell it from a second clan", () =>
    withBoth(
      Effect.fnUntraced(function* ({ pax, pox }) {
        for (const name of ALICES) {
          yield* sync(name, "The Pox", { joinedOn: "2026-12-01" });
        }
        yield* claim("Alice");
        assert.deepStrictEqual(yield* clanNames, ["The Pax", "The Pox"]);
        assert.deepInclude(yield* managementOf("Alice"), {
          claim: "pending",
          renamedFrom: null,
          isNameInUse: false,
        });
        const sql = yield* SqlClient.SqlClient;
        assert.deepStrictEqual(
          yield* sql`select id, owner_id from clans order by id`,
          [
            { id: pax.clanId, ownerId: accountIdOf("Alice") },
            { id: pox.clanId, ownerId: accountIdOf("Zed") },
          ],
        );
      }),
    ),
  );
});

describe("a clan that lost its name", () => {
  const withLost = <A, E, R>(
    test: (ids: {
      readonly pax: Effect.Success<ReturnType<typeof fillClan>>;
      readonly pox: Effect.Success<ReturnType<typeof fillClan>>;
    }) => Effect.Effect<A, E, R>,
  ) => withBoth((ids) => Effect.andThen(syncAll(ALICES, "The Pox"), test(ids)));

  it.effect("can't be run through the name, nor can the other one", () =>
    withLost(
      Effect.fnUntraced(function* ({ pax, pox }) {
        const before = yield* contentOf(pox.clanId);
        // Both are back, in the clan that has the name now.
        yield* change("Zed", { clanRank: 126, days: 0 });
        yield* change("Yan", { days: 0 });
        const pages = yield* ClanPages;
        const editor = yield* CompetitionEditor;
        const syncs = yield* ClanSyncs;
        for (const name of ["Zed", "Yan"]) {
          const id = accountIdOf(name);
          assert.isNull(yield* roleOf(name));
          assert.deepInclude(yield* managementOf(name), {
            role: null,
            staff: [],
          });
          assert.deepInclude(yield* pages.customization(id), {
            clan: { name: "The Pox", canEdit: false },
            status: null,
            page: { logo: null, banner: null, links: {} },
          });
          assert.strictEqual(
            yield* tagOf(asRequest(pages.save(id, { links: {}, moves: true }))),
            "NotClanEditor",
          );
          assert.strictEqual(yield* tagOf(syncs.overview(id)), "NotClanStaff");
          for (const { competitionId } of [pax, pox]) {
            assert.strictEqual(
              yield* tagOf(editor.remove(id, competitionId)),
              "NotClanStaff",
            );
          }
        }
        for (const name of ["Alice", "Bob"]) {
          assert.strictEqual(
            yield* tagOf(editor.remove(accountIdOf(name), pox.competitionId)),
            "CompetitionNotFound",
          );
        }

        yield* claim("Zed");
        assert.deepInclude(yield* managementOf("Zed"), {
          claim: "pending",
          renamedFrom: null,
          isNameInUse: true,
        });
        assert.strictEqual(yield* roleOf("Alice"), `owner of ${pax.clanId}`);
        assert.deepStrictEqual(yield* contentOf(pox.clanId), before);
      }),
    ),
  );

  it.effect("comes back with its new name, and everything", () =>
    withLost(
      Effect.fnUntraced(function* ({ pax, pox }) {
        const sql = yield* SqlClient.SqlClient;
        yield* insert(
          "discord_watches",
          ["the pax", "the pox"].map((targetId) => ({
            id: targetId,
            channelId: targetId,
            targetType: "clan",
            targetId,
          })),
        );
        const both = Effect.all([contentOf(pax.clanId), contentOf(pox.clanId)]);
        const before = yield* both;
        yield* insertOthers(ZEDS.slice(1), "Zeta");
        yield* change("Zed", { clanRank: 126, days: 60 });
        yield* syncAll([...ZEDS.slice(1), "Yan"], "Zeta", "Zed");
        // Everyone of The Pox says that Alice owns it. They don't count here.
        yield* sync("Zed", "Zeta", { owner: "Zed" });

        assert.deepStrictEqual(yield* clanNames, ["The Pox", "Zeta"]);
        assert.deepStrictEqual(yield* both, before);
        assert.strictEqual(yield* roleOf("Zed"), `owner of ${pox.clanId}`);
        assert.strictEqual(yield* roleOf("Yan"), `staff of ${pox.clanId}`);
        assert.strictEqual(yield* roleOf("Alice"), `owner of ${pax.clanId}`);
        assert.deepStrictEqual(
          yield* sql`
            select channel_id, target_id from discord_watches order by channel_id
          `,
          [
            { channelId: "the pax", targetId: "the pax" },
            { channelId: "the pox", targetId: "the pox" },
          ],
        );
      }),
    ),
  );

  it.effect("gets it back when the other one has a new one", () =>
    withLost(
      Effect.fnUntraced(function* ({ pox }) {
        yield* syncAll(ALICES, "The Pix");
        assert.deepStrictEqual(yield* clanNames, ["The Pix", "The Pox (lost)"]);
        yield* change("Zed", { clanRank: 126, days: 60 });
        yield* insertOthers(ZEDS.slice(1), "The Pox");
        yield* syncAll(ZEDS, "The Pox", "Zed");
        assert.deepStrictEqual(yield* clanNames, ["The Pix", "The Pox"]);
        assert.strictEqual(yield* roleOf("Zed"), `owner of ${pox.clanId}`);
        assert.strictEqual(yield* roleOf("Yan"), `staff of ${pox.clanId}`);
      }),
    ),
  );
});
