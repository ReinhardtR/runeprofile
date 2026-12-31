import { assert, describe, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import type { ClanLinks } from "@runeprofile/domain/clan";
import type { SupportTier } from "@runeprofile/domain/perks";

import { Players } from "../players/players.ts";
import { Profiles } from "../profiles/profiles.ts";
import { Supporters } from "../supporters/supporters.ts";
import { jpeg, png } from "../testing/pictures.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf, insertMember } from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { TestLayer, World } from "../testing/world.ts";
import { type Changes, ClanPages } from "./clan-pages.ts";
import { Clans } from "./clans.ts";

type Name = "Owner" | "Deputy";

/** Two of the same clan, who each pay for a page. */
const withClan = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    yield* insertMember("Owner", { clanRank: 126 });
    yield* insertMember("Deputy", { clanRank: 125 });
    yield* insert("supporters", [
      {
        accountId: accountIdOf("Owner"),
        patreonUserId: "u1",
        patreonTier: "clan",
      },
      {
        accountId: accountIdOf("Deputy"),
        patreonUserId: "u2",
        patreonTier: "clan",
      },
    ]);
    return yield* test;
  }).pipe(Effect.provide(TestLayer));

const change = Effect.fnUntraced(function* (
  table: "accounts" | "supporters" | "clan_pages",
  columns: Record<string, unknown>,
  name?: Name,
) {
  const sql = yield* SqlClient.SqlClient;
  const id = table === "accounts" ? "id" : "account_id";
  const of = name ? sql` where ${sql(id)} = ${accountIdOf(name)}` : sql``;
  yield* sql`update ${sql(table)} set ${sql.update(columns)}${of}`;
});
const setTier = (patreonTier: SupportTier | null) =>
  change("supporters", { patreonTier });
const setStatus = (status: "approved" | "blocked") =>
  change("clan_pages", { status });

const read = (name: Name) =>
  Effect.flatMap(ClanPages, (pages) => pages.customization(accountIdOf(name)));

const save = Effect.fnUntraced(function* (
  name: Name,
  changes: Partial<Changes> = {},
) {
  const pages = yield* ClanPages;
  yield* asRequest(
    pages.save(accountIdOf(name), { links: {}, moves: false, ...changes }),
  );
  return yield* read(name);
});

const publicPage = (clan = "The Pax") =>
  Effect.flatMap(Clans, (clans) => clans.page(clan));

const DISCORD: ClanLinks = { discord: "https://discord.gg/pax" };

describe("who can change a clan's page", () => {
  it.effect("is only the owner", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* tagOf(save("Deputy")), "NotClanEditor");
      assert.strictEqual((yield* save("Owner")).status, "pending");
    }).pipe(withClan),
  );

  it.effect("or someone with permission, for as long as they have it", () =>
    Effect.gen(function* () {
      const profiles = yield* Profiles;
      const canCustomize = (name: Name) =>
        Effect.map(
          profiles.account(accountIdOf(name)),
          ({ canCustomizeClan }) => canCustomizeClan,
        );
      const setEditor = (isClanEditor: boolean) =>
        change("supporters", { isClanEditor }, "Deputy");
      assert.isTrue(yield* canCustomize("Owner"));
      assert.isFalse(yield* canCustomize("Deputy"));

      yield* setEditor(true);
      assert.isTrue(yield* canCustomize("Deputy"));
      yield* save("Deputy");
      yield* setStatus("approved");
      assert.isNotNull(yield* publicPage());

      // It isn't the perks, and it needs a clan.
      yield* setTier(null);
      assert.strictEqual(yield* tagOf(save("Deputy")), "ClanSupportRequired");
      yield* setTier("clan");
      yield* setEditor(false);
      assert.isNull(yield* publicPage());
      yield* setEditor(true);
      yield* change("accounts", { clanName: null });
      assert.isFalse(yield* canCustomize("Deputy"));
      assert.strictEqual(yield* tagOf(save("Deputy")), "NotClanEditor");
      assert.isNull((yield* read("Deputy")).clan);
    }).pipe(withClan),
  );

  it.effect("needs the clan tier, or clan perks from an admin", () =>
    Effect.gen(function* () {
      const { files } = yield* World;
      for (const tier of ["supporter", null] as const) {
        yield* setTier(tier);
        assert.strictEqual(
          yield* tagOf(save("Owner", { logo: png() })),
          "ClanSupportRequired",
        );
      }
      assert.strictEqual(files.size, 0);
      yield* change("supporters", { hasFreeClanPerks: true });
      assert.strictEqual((yield* save("Owner")).status, "pending");
    }).pipe(withClan),
  );

  it.effect("is nobody without a profile", () =>
    Effect.gen(function* () {
      const pages = yield* ClanPages;
      const nobody = accountIdOf("Nobody");
      assert.strictEqual(
        yield* tagOf(pages.customization(nobody)),
        "AccountNotFound",
      );
    }).pipe(withClan),
  );
});

describe("our approval", () => {
  it.effect("is needed once, and later changes show right away", () =>
    Effect.gen(function* () {
      assert.isNull((yield* read("Owner")).status);
      yield* save("Owner", { links: DISCORD });
      assert.isNull(yield* publicPage());

      yield* setStatus("approved");
      assert.deepStrictEqual(yield* publicPage(), {
        logo: null,
        banner: null,
        links: DISCORD,
      });
      const links = { twitch: "https://twitch.tv/pax" };
      const { status } = yield* save("Owner", { links });
      assert.strictEqual(status, "approved");
      assert.deepStrictEqual((yield* publicPage("the pax"))?.links, links);
    }).pipe(withClan),
  );

  it.effect("is asked for in our Discord once for each clan", () =>
    Effect.gen(function* () {
      const { news } = yield* World;
      yield* save("Owner");
      yield* save("Owner");
      yield* setStatus("approved");
      yield* save("Owner");
      yield* change("accounts", { clanName: "Other" });
      yield* save("Owner");
      assert.deepStrictEqual(
        news.map(({ fields }) => fields.map(({ value }) => value)),
        [
          ["The Pax", "Owner"],
          ["Other", "Owner"],
        ],
      );
    }).pipe(withClan),
  );

  it.effect("doesn't come after we blocked the page", () =>
    Effect.gen(function* () {
      const { files } = yield* World;
      yield* save("Owner");
      yield* setStatus("blocked");
      assert.isNull(yield* publicPage());
      assert.strictEqual(
        yield* tagOf(save("Owner", { logo: png() })),
        "ClanPageBlocked",
      );
      assert.strictEqual(files.size, 0);

      // Not by moving to another clan either.
      yield* change("accounts", { clanName: "Other" });
      assert.strictEqual(yield* tagOf(save("Owner")), "ClanPageBlocked");
      assert.strictEqual((yield* read("Owner")).status, "blocked");
    }).pipe(withClan),
  );

  it.effect("is for one clan, so another one needs it again", () =>
    Effect.gen(function* () {
      yield* save("Owner");
      yield* setStatus("approved");
      yield* change("accounts", { clanName: "THE PAX" });
      assert.strictEqual((yield* save("Owner")).status, "approved");

      yield* change("accounts", { clanName: "Other" });
      assert.isNull(yield* publicPage("Other"));
      assert.isNull(yield* publicPage("The Pax"));
      assert.isNull((yield* read("Owner")).status);
      assert.strictEqual((yield* save("Owner")).status, "pending");
      assert.isNull(yield* publicPage("Other"));
    }).pipe(withClan),
  );

  it.effect("stays when support or ownership ends and comes back", () =>
    Effect.gen(function* () {
      yield* save("Owner");
      yield* setStatus("approved");
      yield* setTier("supporter");
      assert.isNull(yield* publicPage());
      yield* setTier("clan");
      assert.isNotNull(yield* publicPage());
      yield* change("accounts", { clanRank: 0 }, "Owner");
      assert.isNull(yield* publicPage());
      yield* change("accounts", { clanRank: 126 }, "Owner");
      assert.isNotNull(yield* publicPage());
    }).pipe(withClan),
  );

  it.effect("can't be given to two pages of a clan", () =>
    Effect.gen(function* () {
      yield* insert("clan_pages", [
        {
          accountId: accountIdOf("Owner"),
          clanName: "The Pax",
          status: "approved",
        },
        { accountId: accountIdOf("Deputy"), clanName: "the pax" },
      ]);
      assert.isTrue(Exit.isFailure(yield* Effect.exit(setStatus("approved"))));
    }).pipe(withClan),
  );
});

describe("two profiles on one Patreon", () => {
  // The deputy has a clan of their own.
  const withShared = <A, E, R>(test: Effect.Effect<A, E, R>) =>
    change("supporters", { patreonUserId: "u1" }).pipe(
      Effect.andThen(
        change("accounts", { clanName: "Second", clanRank: 126 }, "Deputy"),
      ),
      Effect.andThen(test),
      withClan,
    );

  const PATRON = { userId: "u1", tier: "clan" } as const;
  const connect = Effect.fnUntraced(function* (name: Name) {
    const supporters = yield* Supporters;
    yield* asRequest(supporters.connect(accountIdOf(name), PATRON));
  });
  const disconnect = Effect.fnUntraced(function* (name: Name) {
    const supporters = yield* Supporters;
    yield* asRequest(supporters.disconnect(accountIdOf(name)));
  });
  /** Whose page the Patreon covers. */
  const covered = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ readonly username: string }>`
      select username from supporters join accounts on id = account_id
      where has_patreon_clan_page
    `;
    return rows.map(({ username }) => username);
  });
  const insertPages = insert("clan_pages", [
    {
      accountId: accountIdOf("Owner"),
      clanName: "The Pax",
      status: "approved",
    },
    {
      accountId: accountIdOf("Deputy"),
      clanName: "Second",
      status: "approved",
    },
  ]);

  it.effect("get one clan page, which can move", () =>
    Effect.gen(function* () {
      const { files } = yield* World;
      const start = yield* read("Deputy");
      assert.isTrue(start.hasClanPerks);
      assert.isNull(start.elsewhere);
      assert.deepStrictEqual(start.patreon?.otherProfiles, ["Owner"]);
      assert.isTrue((yield* save("Owner", { links: DISCORD })).isCovered);
      yield* setStatus("approved");

      assert.strictEqual((yield* read("Deputy")).elsewhere, "Owner");
      assert.strictEqual(
        yield* tagOf(save("Deputy", { logo: png() })),
        "ClanPageElsewhere",
      );
      assert.strictEqual(files.size, 0);
      assert.isNotNull(yield* publicPage());

      const moved = yield* save("Deputy", { moves: true });
      assert.deepStrictEqual(
        [moved.status, moved.elsewhere],
        ["pending", null],
      );
      yield* setStatus("approved");
      assert.isNull(yield* publicPage());
      assert.isNotNull(yield* publicPage("Second"));

      // And back. It was approved before, so it shows right away.
      const { status, isCovered, elsewhere } = yield* read("Owner");
      assert.deepStrictEqual(
        { status, isCovered, elsewhere },
        {
          status: "approved",
          isCovered: false,
          elsewhere: "Deputy",
        },
      );
      yield* save("Owner", { links: DISCORD, moves: true });
      assert.isNotNull(yield* publicPage());
      assert.isNull(yield* publicPage("Second"));
    }).pipe(withShared),
  );

  it.effect("can't both get one by connecting later", () =>
    Effect.gen(function* () {
      yield* insertPages;
      yield* connect("Owner");
      yield* connect("Deputy");
      assert.deepStrictEqual(yield* covered, ["Owner"]);
      assert.isNotNull(yield* publicPage());
      assert.isNull(yield* publicPage("Second"));
      // Connecting again keeps it, and the other can take over once it's free.
      yield* connect("Owner");
      assert.isNotNull(yield* publicPage());
      yield* disconnect("Owner");
      assert.isNull(yield* publicPage());
      const { isCovered, elsewhere } = yield* read("Deputy");
      assert.deepStrictEqual([isCovered, elsewhere], [false, null]);
      yield* save("Deputy");
      assert.isNotNull(yield* publicPage("Second"));
      // The database holds the line too.
      const both = change("supporters", {
        patreonUserId: "u1",
        hasPatreonClanPage: true,
      });
      assert.isTrue(Exit.isFailure(yield* Effect.exit(both)));
    }).pipe(withShared),
  );

  it.effect("leave it for the other one with free clan perks", () =>
    Effect.gen(function* () {
      const setFree = (hasFreeClanPerks: boolean) =>
        change("supporters", { hasFreeClanPerks }, "Owner");
      const bothShow = Effect.gen(function* () {
        assert.isNotNull(yield* publicPage());
        assert.isNotNull(yield* publicPage("Second"));
      });
      yield* insertPages;
      yield* setFree(true);
      yield* connect("Owner");
      yield* connect("Deputy");
      yield* bothShow;

      // Or don't keep it, when they were given later.
      yield* disconnect("Deputy");
      yield* setFree(false);
      yield* connect("Owner");
      assert.deepStrictEqual(yield* covered, ["Owner"]);
      yield* setFree(true);
      yield* connect("Deputy");
      yield* bothShow;
    }).pipe(withShared),
  );

  it.effect("can each save one when one of them has it for free", () =>
    Effect.gen(function* () {
      yield* save("Owner");
      yield* change("supporters", { hasFreeClanPerks: true }, "Owner");
      assert.isNull((yield* read("Deputy")).elsewhere);
      yield* save("Deputy");
      yield* setStatus("approved");
      assert.isNotNull(yield* publicPage());
      assert.isNotNull(yield* publicPage("Second"));
      assert.deepStrictEqual(yield* covered, ["Deputy"]);
    }).pipe(withShared),
  );
});

describe("pictures", () => {
  it.effect("are saved, kept, replaced and taken off", () =>
    Effect.gen(function* () {
      const { files } = yield* World;
      const first = yield* save("Owner", { logo: png(), banner: jpeg() });
      const { logo, banner } = first.page;
      assert.match(String(logo), /^[\da-f-]{36}\.png$/);
      assert.match(String(banner), /^[\da-f-]{36}\.jpg$/);
      assert.sameMembers(
        [...files.keys()],
        [`clan-images/${logo}`, `clan-images/${banner}`],
      );
      assert.deepStrictEqual((yield* save("Owner")).page, first.page);

      const second = yield* save("Owner", { logo: png(), banner: null });
      assert.isNull(second.page.banner);
      assert.notStrictEqual(second.page.logo, logo);
      assert.deepStrictEqual(
        [...files.keys()],
        [`clan-images/${second.page.logo}`],
      );
    }).pipe(withClan),
  );

  const HTML = {
    bytes: new TextEncoder().encode("<script>alert(1)</script>".repeat(4)),
  };
  it.effect.each<readonly [string, Partial<Changes>]>([
    ["a page", { logo: HTML }],
    ["nothing", { logo: { bytes: new Uint8Array() } }],
    ["the other type", { logo: jpeg() }],
    ["another size", { logo: png(5000, 5000) }],
    ["one good and one of another type", { logo: png(), banner: png() }],
    ["one good and one too small", { logo: png(), banner: jpeg(100, 100) }],
    ["cut off", { banner: { bytes: jpeg().bytes.slice(0, 12) } }],
    ["only a start", { banner: { bytes: new Uint8Array([0xff, 0xd8, 0xff]) } }],
  ])("that are %s are refused, and leave nothing behind", ([, changes]) =>
    Effect.gen(function* () {
      const { files } = yield* World;
      assert.strictEqual(yield* tagOf(save("Owner", changes)), "InvalidImage");
      assert.strictEqual(files.size, 0);
      assert.isNull((yield* read("Owner")).status);
    }).pipe(withClan),
  );

  it.effect("go with the profile", () =>
    Effect.gen(function* () {
      const { files } = yield* World;
      const sql = yield* SqlClient.SqlClient;
      const players = yield* Players;
      yield* save("Owner", { logo: png(), banner: jpeg() });
      yield* asRequest(players.remove(accountIdOf("Owner")));
      assert.strictEqual(files.size, 0);
      assert.deepStrictEqual(yield* sql`select from clan_pages`, []);
    }).pipe(withClan),
  );
});
