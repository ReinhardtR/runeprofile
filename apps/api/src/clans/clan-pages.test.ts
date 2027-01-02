import { assert, describe, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import type { ClanLinks } from "@runeprofile/domain/clan";
import type { SupportTier } from "@runeprofile/domain/perks";

import { Players } from "../players/players.ts";
import { Profiles } from "../profiles/profiles.ts";
import { Supporters } from "../supporters/supporters.ts";
import { jpeg, png } from "../testing/images.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf, insertMember } from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { TestLayer, World, whileNewsIsDown } from "../testing/world.ts";
import { type ClanPageChanges, ClanPages } from "./clan-pages.ts";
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

const changeRows = Effect.fnUntraced(function* (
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
  changeRows("supporters", { patreonTier });
const setStatus = (status: "approved" | "blocked" | "replaced") =>
  changeRows("clan_pages", { status });

const readPage = (name: Name) =>
  ClanPages.use((pages) => pages.customization(accountIdOf(name)));

const savePage = Effect.fnUntraced(function* (
  name: Name,
  changes: Partial<ClanPageChanges> = {},
) {
  const pages = yield* ClanPages;
  yield* asRequest(
    pages.save(accountIdOf(name), { links: {}, moves: false, ...changes }),
  );
  return yield* readPage(name);
});

const publicPage = (clan = "The Pax") => Clans.use((clans) => clans.page(clan));

const DISCORD: ClanLinks = { discord: "https://discord.gg/pax" };

describe("who can change a clan's page", () => {
  it.effect("is only the owner", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* tagOf(savePage("Deputy")), "NotClanEditor");
      assert.strictEqual((yield* savePage("Owner")).status, "pending");
    }).pipe(withClan),
  );

  it.effect("or someone with permission, for as long as they have it", () =>
    Effect.gen(function* () {
      const profiles = yield* Profiles;
      const canCustomize = (name: Name) =>
        Effect.map(
          profiles.accountInfo(accountIdOf(name)),
          ({ canCustomizeClan }) => canCustomizeClan,
        );
      const changeDeputy = (columns: { readonly isClanEditor: boolean }) =>
        changeRows("supporters", columns, "Deputy");
      assert.isTrue(yield* canCustomize("Owner"));
      assert.isFalse(yield* canCustomize("Deputy"));

      yield* changeDeputy({ isClanEditor: true });
      assert.isTrue(yield* canCustomize("Deputy"));
      yield* savePage("Deputy");
      yield* setStatus("approved");
      assert.isNotNull(yield* publicPage());

      // It isn't the perks, and it needs a clan.
      yield* setTier(null);
      assert.strictEqual(
        yield* tagOf(savePage("Deputy")),
        "ClanSupportRequired",
      );
      yield* setTier("clan");
      yield* changeDeputy({ isClanEditor: false });
      assert.isNull(yield* publicPage());
      yield* changeDeputy({ isClanEditor: true });
      yield* changeRows("accounts", { clanName: null });
      assert.isFalse(yield* canCustomize("Deputy"));
      assert.strictEqual(yield* tagOf(savePage("Deputy")), "NotClanEditor");
      assert.isNull((yield* readPage("Deputy")).clan);
    }).pipe(withClan),
  );

  it.effect("needs the clan tier, or clan perks from an admin", () =>
    Effect.gen(function* () {
      const { files } = yield* World;
      for (const tier of ["supporter", null] as const) {
        yield* setTier(tier);
        assert.strictEqual(
          yield* tagOf(savePage("Owner", { logo: png() })),
          "ClanSupportRequired",
        );
      }
      assert.strictEqual(files.size, 0);
      yield* changeRows("supporters", { hasFreeClanPerks: true });
      assert.strictEqual((yield* savePage("Owner")).status, "pending");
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
      assert.isNull((yield* readPage("Owner")).status);
      yield* savePage("Owner", { links: DISCORD });
      assert.isNull(yield* publicPage());

      yield* setStatus("approved");
      assert.deepStrictEqual(yield* publicPage(), {
        logo: null,
        banner: null,
        links: DISCORD,
      });
      const links = { twitch: "https://twitch.tv/pax" };
      const { status } = yield* savePage("Owner", { links });
      assert.strictEqual(status, "approved");
      assert.deepStrictEqual((yield* publicPage("the pax"))?.links, links);
    }).pipe(withClan),
  );

  it.effect("is asked for in our Discord once for each clan", () =>
    Effect.gen(function* () {
      const { news } = yield* World;
      yield* savePage("Owner");
      yield* savePage("Owner");
      yield* setStatus("approved");
      yield* savePage("Owner");
      yield* changeRows("accounts", { clanName: "Other" });
      yield* savePage("Owner");
      assert.deepStrictEqual(
        news.map(({ fields }) => fields.map(({ value }) => value)),
        [
          ["The Pax", "Owner"],
          ["Other", "Owner"],
        ],
      );
    }).pipe(withClan),
  );

  it.effect("is asked for again until our Discord takes it", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const sql = yield* SqlClient.SqlClient;
      const askAgain = ClanPages.use((pages) => pages.tellOfWaiting);
      const clansTold = () => world.news.map(({ fields }) => fields[0]?.value);

      yield* whileNewsIsDown(savePage("Owner"));
      assert.isEmpty(world.news);

      // Not yet: the save itself can still be telling.
      yield* askAgain;
      assert.isEmpty(world.news);
      yield* sql`
        update clan_pages set updated_at = now() - interval '6 minutes'
      `;
      yield* askAgain;
      yield* askAgain;
      assert.deepStrictEqual(clansTold(), ["The Pax"]);

      yield* setStatus("approved");
      world.kv.clear();
      yield* askAgain;
      assert.lengthOf(world.news, 1);
    }).pipe(withClan),
  );

  it.effect("is remembered with one write, as KV takes one a second", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const writes: Array<string> = [];
      const { kv } = world;
      const [set, remove] = [kv.set.bind(kv), kv.delete.bind(kv)];
      kv.set = (key, value) => {
        writes.push(`put ${value}`);
        return set(key, value);
      };
      kv.delete = (key) => {
        writes.push("delete");
        return remove(key);
      };

      yield* savePage("Owner");
      assert.deepStrictEqual(writes, ["put the pax"]);

      // What we heard of before says nothing about this one.
      yield* changeRows("accounts", { clanName: "Other" });
      yield* whileNewsIsDown(savePage("Owner"));
      assert.deepStrictEqual(writes, ["put the pax", "delete"]);
    }).pipe(withClan),
  );

  it.effect("doesn't come after we blocked the page", () =>
    Effect.gen(function* () {
      const { files } = yield* World;
      yield* savePage("Owner");
      yield* setStatus("blocked");
      assert.isNull(yield* publicPage());
      assert.strictEqual(
        yield* tagOf(savePage("Owner", { logo: png() })),
        "ClanPageBlocked",
      );
      assert.strictEqual(files.size, 0);

      // Not by moving to another clan either.
      yield* changeRows("accounts", { clanName: "Other" });
      assert.strictEqual(yield* tagOf(savePage("Owner")), "ClanPageBlocked");
      assert.strictEqual((yield* readPage("Owner")).status, "blocked");
    }).pipe(withClan),
  );

  it.effect("is for one clan, so another one needs it again", () =>
    Effect.gen(function* () {
      yield* savePage("Owner");
      yield* setStatus("approved");
      yield* changeRows("accounts", { clanName: "THE PAX" });
      assert.strictEqual((yield* savePage("Owner")).status, "approved");

      yield* changeRows("accounts", { clanName: "Other" });
      assert.isNull(yield* publicPage("Other"));
      assert.isNull(yield* publicPage("The Pax"));
      assert.isNull((yield* readPage("Owner")).status);
      assert.strictEqual((yield* savePage("Owner")).status, "pending");
      assert.isNull(yield* publicPage("Other"));
    }).pipe(withClan),
  );

  it.effect("is asked for again once another page took its place", () =>
    Effect.gen(function* () {
      const { files, news } = yield* World;
      const { page } = yield* savePage("Owner", {
        links: DISCORD,
        logo: png(),
      });
      yield* setStatus("replaced");
      assert.isNull(yield* publicPage());
      const replaced = yield* readPage("Owner");
      assert.isNull(replaced.status);
      assert.deepStrictEqual(replaced.page, page);
      assert.strictEqual(files.size, 1);
      yield* ClanPages.use((pages) => pages.tellOfWaiting);
      assert.lengthOf(news, 1);

      assert.strictEqual(
        (yield* savePage("Owner", { links: DISCORD })).status,
        "pending",
      );
      assert.lengthOf(news, 2);
      assert.isNull(yield* publicPage());
      yield* setStatus("approved");
      assert.deepStrictEqual(yield* publicPage(), page);
    }).pipe(withClan),
  );

  it.effect("stays when support or ownership ends and comes back", () =>
    Effect.gen(function* () {
      yield* savePage("Owner");
      yield* setStatus("approved");
      yield* setTier("supporter");
      assert.isNull(yield* publicPage());
      yield* setTier("clan");
      assert.isNotNull(yield* publicPage());
      yield* changeRows("accounts", { clanRank: 0 }, "Owner");
      assert.isNull(yield* publicPage());
      yield* changeRows("accounts", { clanRank: 126 }, "Owner");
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
    changeRows("supporters", { patreonUserId: "u1" }).pipe(
      Effect.andThen(
        changeRows("accounts", { clanName: "Second", clanRank: 126 }, "Deputy"),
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
      const start = yield* readPage("Deputy");
      assert.isTrue(start.hasClanPerks);
      assert.isNull(start.elsewhere);
      assert.deepStrictEqual(start.patreon?.otherProfiles, ["Owner"]);
      assert.isTrue((yield* savePage("Owner", { links: DISCORD })).isCovered);
      yield* setStatus("approved");

      assert.strictEqual((yield* readPage("Deputy")).elsewhere, "Owner");
      assert.strictEqual(
        yield* tagOf(savePage("Deputy", { logo: png() })),
        "ClanPageElsewhere",
      );
      assert.strictEqual(files.size, 0);
      assert.isNotNull(yield* publicPage());

      const moved = yield* savePage("Deputy", { moves: true });
      assert.deepStrictEqual(
        [moved.status, moved.elsewhere],
        ["pending", null],
      );
      yield* setStatus("approved");
      assert.isNull(yield* publicPage());
      assert.isNotNull(yield* publicPage("Second"));

      // And back. It was approved before, so it shows right away.
      const { status, isCovered, elsewhere } = yield* readPage("Owner");
      assert.deepStrictEqual(
        { status, isCovered, elsewhere },
        {
          status: "approved",
          isCovered: false,
          elsewhere: "Deputy",
        },
      );
      yield* savePage("Owner", { links: DISCORD, moves: true });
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
      const { isCovered, elsewhere } = yield* readPage("Deputy");
      assert.deepStrictEqual([isCovered, elsewhere], [false, null]);
      yield* savePage("Deputy");
      assert.isNotNull(yield* publicPage("Second"));
      // The database holds the line too.
      const both = changeRows("supporters", {
        patreonUserId: "u1",
        hasPatreonClanPage: true,
      });
      assert.isTrue(Exit.isFailure(yield* Effect.exit(both)));
    }).pipe(withShared),
  );

  it.effect("leave it for the other one with free clan perks", () =>
    Effect.gen(function* () {
      const changeOwner = (columns: { readonly hasFreeClanPerks: boolean }) =>
        changeRows("supporters", columns, "Owner");
      const bothShow = Effect.gen(function* () {
        assert.isNotNull(yield* publicPage());
        assert.isNotNull(yield* publicPage("Second"));
      });
      yield* insertPages;
      yield* changeOwner({ hasFreeClanPerks: true });
      yield* connect("Owner");
      yield* connect("Deputy");
      yield* bothShow;

      // Or don't keep it, when they were given later.
      yield* disconnect("Deputy");
      yield* changeOwner({ hasFreeClanPerks: false });
      yield* connect("Owner");
      assert.deepStrictEqual(yield* covered, ["Owner"]);
      yield* changeOwner({ hasFreeClanPerks: true });
      yield* connect("Deputy");
      yield* bothShow;
    }).pipe(withShared),
  );

  it.effect("can each save one when one of them has it for free", () =>
    Effect.gen(function* () {
      yield* savePage("Owner");
      yield* changeRows("supporters", { hasFreeClanPerks: true }, "Owner");
      assert.isNull((yield* readPage("Deputy")).elsewhere);
      yield* savePage("Deputy");
      yield* setStatus("approved");
      assert.isNotNull(yield* publicPage());
      assert.isNotNull(yield* publicPage("Second"));
      assert.deepStrictEqual(yield* covered, ["Deputy"]);
    }).pipe(withShared),
  );
});

describe("images", () => {
  it.effect("are saved, kept, replaced and taken off", () =>
    Effect.gen(function* () {
      const { files } = yield* World;
      const first = yield* savePage("Owner", { logo: png(), banner: jpeg() });
      const { logo, banner } = first.page;
      assert.match(String(logo), /^[\da-f-]{36}\.png$/);
      assert.match(String(banner), /^[\da-f-]{36}\.jpg$/);
      assert.sameMembers(
        [...files.keys()],
        [`clan-images/${logo}`, `clan-images/${banner}`],
      );
      assert.deepStrictEqual((yield* savePage("Owner")).page, first.page);

      const second = yield* savePage("Owner", { logo: png(), banner: null });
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
  it.effect.each<readonly [string, Partial<ClanPageChanges>]>([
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
      assert.strictEqual(
        yield* tagOf(savePage("Owner", changes)),
        "InvalidImage",
      );
      assert.strictEqual(files.size, 0);
      assert.isNull((yield* readPage("Owner")).status);
    }).pipe(withClan),
  );

  it.effect("go with the profile", () =>
    Effect.gen(function* () {
      const { files } = yield* World;
      const sql = yield* SqlClient.SqlClient;
      const players = yield* Players;
      yield* savePage("Owner", { logo: png(), banner: jpeg() });
      yield* asRequest(players.remove(accountIdOf("Owner")));
      assert.strictEqual(files.size, 0);
      assert.deepStrictEqual(yield* sql`select from clan_pages`, []);
    }).pipe(withClan),
  );
});
