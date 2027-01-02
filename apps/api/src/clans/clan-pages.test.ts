import { assert, describe, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import type { ClanLinks, ClanPage } from "@runeprofile/domain/clan";
import type { SupportTier } from "@runeprofile/domain/perks";

import { Players } from "../players/players.ts";
import { Supporters } from "../supporters/supporters.ts";
import { jpeg, png } from "../testing/images.ts";
import { asRequest } from "../testing/request.ts";
import {
  accountIdOf,
  insertClan,
  insertLook,
  insertMember,
  insertStaff,
} from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { TestLayer, World, whileNewsIsDown } from "../testing/world.ts";
import { ClanClaims } from "./clan-claims.ts";
import { type ClanPageChanges, ClanPages } from "./clan-pages.ts";
import { Clans } from "./clans.ts";

type Name = "Owner" | "Deputy";

/** The owner of a clan and their staff, who each can pay for the page. */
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
    yield* insertStaff("Deputy", yield* insertClan("Owner"));
    return yield* test;
  }).pipe(Effect.provide(TestLayer));

const changeRows = Effect.fnUntraced(function* (
  table: "accounts" | "supporters",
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
const setStatus = (status: "approved" | "blocked") =>
  SqlClient.SqlClient.use(
    (sql) => sql`
      update clan_looks set status = ${status}, approved_at = updated_at
    `,
  );
/** As if they have a clan of their own, which they claimed. */
const moveToOwnClan = Effect.fnUntraced(function* (name: Name, clan: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* changeRows("accounts", { clanName: clan, clanRank: 126 }, name);
  yield* sql`update clans set owner_id = null where owner_id = ${accountIdOf(name)}`;
  yield* insertClan(name, clan);
});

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

const countLooks = SqlClient.SqlClient.use(
  (sql) => sql<{ readonly clanId: number }>`select clan_id from clan_looks`,
).pipe(Effect.map((rows) => rows.length));

describe("who can change a clan's page", () => {
  it.effect("is the owner who claimed it, and their staff", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      assert.strictEqual((yield* savePage("Owner")).status, "pending");
      assert.strictEqual((yield* savePage("Deputy")).status, "pending");

      yield* sql`delete from clan_staff`;
      assert.strictEqual(yield* tagOf(savePage("Deputy")), "NotClanEditor");
      const { clan, status } = yield* readPage("Deputy");
      assert.deepStrictEqual(clan, { name: "The Pax", canEdit: false });
      assert.isNull(status);

      // Anyone can say that they own it.
      yield* changeRows("accounts", { clanRank: 126 }, "Deputy");
      assert.strictEqual(yield* tagOf(savePage("Deputy")), "NotClanEditor");
      assert.strictEqual(yield* countLooks, 1);
    }).pipe(withClan),
  );

  it.effect("is nobody who left, or whose clan is blocked", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* savePage("Owner");
      yield* setStatus("approved");
      yield* changeRows("accounts", { clanName: null }, "Deputy");
      assert.strictEqual(yield* tagOf(savePage("Deputy")), "NotClanEditor");
      assert.isNull((yield* readPage("Deputy")).clan);

      assert.isNotNull(yield* publicPage());
      yield* sql`update clans set blocked_at = now()`;
      assert.isNull(yield* publicPage());
      assert.strictEqual(yield* tagOf(savePage("Owner")), "NotClanEditor");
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

describe("a page after the clan got another owner", () => {
  const TWITCH: ClanLinks = { twitch: "https://twitch.tv/pax" };
  const withNewOwner = <A, E, R>(test: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* savePage("Owner", { links: DISCORD, logo: png() });
      yield* setStatus("approved");
      yield* changeRows("accounts", { clanRank: 126 }, "Deputy");
      yield* changeRows("accounts", { clanRank: 1 }, "Owner");
      yield* sql`
        update clans
        set owner_id = ${accountIdOf("Deputy")},
          claimed_at = clock_timestamp()
      `;
      return yield* test;
    }).pipe(withClan);
  /** What an admin does to a change. */
  const approveChange = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`delete from clan_looks where status = 'approved'`;
    yield* setStatus("approved");
  });
  const shownLinks = Effect.map(publicPage(), (page) => page?.links);

  it.effect("stays, while their first change waits for us", () =>
    Effect.gen(function* () {
      const { files, news } = yield* World;
      const shown = yield* publicPage();
      const first = yield* savePage("Deputy", { links: TWITCH, logo: png() });
      assert.strictEqual(first.status, "approved");
      assert.deepStrictEqual<ClanPage | null>(first.page, shown);
      assert.deepStrictEqual(first.waiting?.links, TWITCH);
      assert.notStrictEqual(first.waiting?.logo, shown?.logo);
      assert.deepStrictEqual(yield* publicPage(), shown);
      assert.strictEqual(files.size, 2);

      const second = yield* savePage("Deputy", { links: TWITCH, logo: png() });
      assert.notStrictEqual(second.waiting?.logo, first.waiting?.logo);
      assert.strictEqual(files.size, 2);
      const third = yield* savePage("Deputy", { links: TWITCH, logo: null });
      assert.isNull(third.waiting?.logo);
      assert.deepStrictEqual(yield* publicPage(), shown);
      assert.strictEqual(files.size, 1);
      assert.lengthOf(news, 2);

      yield* approveChange;
      assert.deepStrictEqual(yield* shownLinks, TWITCH);
      const after = yield* savePage("Deputy", { links: DISCORD });
      assert.deepInclude(after, { status: "approved", waiting: null });
      assert.deepStrictEqual(yield* shownLinks, DISCORD);
      assert.lengthOf(news, 2);
    }).pipe(withNewOwner),
  );

  it.effect("keeps the images that the change leaves as they are", () =>
    Effect.gen(function* () {
      const { files } = yield* World;
      const shown = yield* publicPage();
      const { waiting } = yield* savePage("Deputy", { links: TWITCH });
      assert.strictEqual(waiting?.logo, shown?.logo);
      yield* savePage("Deputy", { logo: null });
      assert.deepStrictEqual(yield* publicPage(), shown);
      assert.strictEqual(files.size, 1);
    }).pipe(withNewOwner),
  );

  it.effect("doesn't change through who owned it, or through staff", () =>
    Effect.gen(function* () {
      const change = { links: TWITCH };
      assert.strictEqual(
        yield* tagOf(savePage("Owner", change)),
        "NotClanEditor",
      );
      assert.isNull((yield* readPage("Owner")).waiting);

      const sql = yield* SqlClient.SqlClient;
      const [clan] = yield* sql<{ readonly id: number }>`select id from clans`;
      yield* insertStaff("Owner", clan?.id ?? 0);
      const { waiting } = yield* savePage("Owner", change);
      assert.deepStrictEqual(waiting?.links, TWITCH);
      assert.deepStrictEqual(yield* shownLinks, DISCORD);
    }).pipe(withNewOwner),
  );

  it.effect("still waits for us once they have another clan", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const [clan] = yield* sql<{ readonly id: number }>`select id from clans`;
      yield* insertMember("Helper");
      yield* insertStaff("Helper", clan?.id ?? 0);
      yield* changeRows("accounts", { clanName: "Other" }, "Deputy");
      const claims = yield* ClanClaims;
      const { clan: other } = yield* claims.lock("Other", { ownerId: null });
      yield* claims.give(other, accountIdOf("Deputy"), "members");
      const pages = yield* ClanPages;
      yield* asRequest(
        pages.save(accountIdOf("Helper"), { links: TWITCH, moves: false }),
      );
      assert.deepStrictEqual(yield* shownLinks, DISCORD);
    }).pipe(withNewOwner),
  );

  it.effect("waits again when the change is of the owner before them", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* savePage("Deputy", { links: TWITCH });
      yield* changeRows("accounts", { clanRank: 126 }, "Owner");
      yield* sql`
        update clans
        set owner_id = ${accountIdOf("Owner")}, claimed_at = clock_timestamp()
      `;
      yield* approveChange;
      assert.deepStrictEqual(yield* shownLinks, TWITCH);
      assert.isNotNull((yield* savePage("Owner")).waiting);
      assert.deepStrictEqual(yield* shownLinks, TWITCH);
    }).pipe(withNewOwner),
  );

  it.effect("waits as before when we never approved it", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* savePage("Owner", { links: DISCORD });
      yield* sql`update clans set claimed_at = clock_timestamp()`;
      const saved = yield* savePage("Owner", { links: TWITCH });
      assert.deepInclude(saved, { status: "pending", waiting: null });
      assert.deepStrictEqual(saved.page.links, TWITCH);
      assert.strictEqual(yield* countLooks, 1);
      assert.isNull(yield* publicPage());
    }).pipe(withClan),
  );
});

describe("one page that someone pays for", () => {
  it.effect("is changed by the others without paying", () =>
    Effect.gen(function* () {
      yield* savePage("Owner", { links: DISCORD });
      yield* setStatus("approved");
      yield* changeRows("supporters", { patreonTier: null }, "Deputy");
      const shared = yield* readPage("Deputy");
      assert.deepInclude(shared, {
        sharedBy: "Owner",
        hasClanPerks: true,
        isCovered: true,
        status: "approved",
      });
      assert.deepStrictEqual(shared.page.links, DISCORD);

      const links = { twitch: "https://twitch.tv/pax" };
      yield* savePage("Deputy", { links });
      assert.deepStrictEqual((yield* publicPage())?.links, links);
      assert.isNull((yield* readPage("Owner")).sharedBy);
      assert.strictEqual(yield* countLooks, 1);
    }).pipe(withClan),
  );

  it.effect("goes to who saves it once that ends", () =>
    Effect.gen(function* () {
      yield* savePage("Owner");
      yield* setStatus("approved");
      yield* changeRows("supporters", { patreonTier: null }, "Owner");
      assert.isNull(yield* publicPage());
      const before = yield* readPage("Deputy");
      assert.deepInclude(before, { sharedBy: null, isCovered: false });
      const after = yield* savePage("Deputy");
      assert.deepInclude(after, { status: "approved", isCovered: true });
      assert.isNotNull(yield* publicPage());
      assert.strictEqual((yield* readPage("Owner")).sharedBy, "Deputy");

      yield* changeRows("supporters", { patreonTier: null }, "Deputy");
      assert.strictEqual(
        yield* tagOf(savePage("Deputy")),
        "ClanSupportRequired",
      );
    }).pipe(withClan),
  );

  it.effect("stays when the one who pays isn't staff anymore", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* savePage("Deputy");
      yield* setStatus("approved");
      yield* sql`delete from clan_staff`;
      assert.isNotNull(yield* publicPage());
      assert.strictEqual((yield* readPage("Owner")).sharedBy, "Deputy");

      yield* insert("bans", {
        accountId: accountIdOf("Deputy"),
        username: "Deputy",
        reason: "Cheating",
      });
      assert.isNull(yield* publicPage());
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
      yield* savePage("Deputy");
      yield* moveToOwnClan("Owner", "Other");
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
        update clan_looks set updated_at = now() - interval '6 minutes'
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

      assert.strictEqual(yield* tagOf(savePage("Deputy")), "ClanPageBlocked");
      assert.strictEqual((yield* readPage("Owner")).status, "blocked");
    }).pipe(withClan),
  );

  it.effect("is for one clan, so another one needs it again", () =>
    Effect.gen(function* () {
      yield* savePage("Owner");
      yield* setStatus("approved");
      yield* changeRows("accounts", { clanName: "THE PAX" });
      assert.strictEqual((yield* savePage("Owner")).status, "approved");

      yield* moveToOwnClan("Owner", "Other");
      assert.isNull(yield* publicPage("Other"));
      assert.isNull(yield* publicPage("The Pax"));
      assert.isNull((yield* readPage("Owner")).status);
      assert.strictEqual((yield* savePage("Owner")).status, "pending");
      assert.isNull(yield* publicPage("Other"));
    }).pipe(withClan),
  );

  it.effect("stays when support ends and comes back, or they leave", () =>
    Effect.gen(function* () {
      yield* savePage("Owner");
      yield* setStatus("approved");
      yield* setTier("supporter");
      assert.isNull(yield* publicPage());
      yield* setTier("clan");
      assert.isNotNull(yield* publicPage());
      yield* changeRows("accounts", { clanName: "Other" }, "Owner");
      assert.isNull(yield* publicPage());
      yield* changeRows("accounts", { clanName: "The Pax" }, "Owner");
      assert.isNotNull(yield* publicPage());
    }).pipe(withClan),
  );
});

describe("two profiles on one Patreon", () => {
  // The deputy has a clan of their own.
  const withShared = <A, E, R>(test: Effect.Effect<A, E, R>) =>
    changeRows("supporters", { patreonUserId: "u1" }).pipe(
      Effect.andThen(moveToOwnClan("Deputy", "Second")),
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
      select username from clan_sponsors join accounts on id = sponsor_id
      where patreon_user_id is not null
    `;
    return rows.map(({ username }) => username);
  });
  const insertPages = Effect.andThen(
    insertLook("Owner"),
    insertLook("Deputy", { clanName: "Second" }),
  );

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
      const sql = yield* SqlClient.SqlClient;
      const both = sql`update clan_sponsors set patreon_user_id = 'u1'`;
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

describe("connecting another Patreon", () => {
  const connect = (userId: string) =>
    Supporters.use((supporters) =>
      asRequest(
        supporters.connect(accountIdOf("Owner"), { userId, tier: "clan" }),
      ),
    );
  const payer = SqlClient.SqlClient.use(
    (sql) =>
      sql<{ readonly patreonUserId: string | null }>`
        select patreon_user_id from clan_sponsors
      `,
  ).pipe(Effect.map(([look]) => look?.patreonUserId));

  it.effect("keeps the page when it can, and lets go of the first", () =>
    Effect.gen(function* () {
      yield* savePage("Owner");
      yield* setStatus("approved");
      yield* connect("u3");
      assert.strictEqual(yield* payer, "u3");
      assert.isNotNull(yield* publicPage());

      // This one is for the page of another clan.
      yield* moveToOwnClan("Deputy", "Second");
      yield* savePage("Deputy");
      yield* connect("u2");
      assert.deepStrictEqual(
        yield* SqlClient.SqlClient.use(
          (sql) => sql`select sponsor_id, patreon_user_id from clan_sponsors
            order by clan_id`,
        ),
        [
          { sponsorId: accountIdOf("Owner"), patreonUserId: null },
          { sponsorId: accountIdOf("Deputy"), patreonUserId: "u2" },
        ],
      );
      assert.isNull(yield* publicPage());
    }).pipe(withClan),
  );

  it.effect("works with what the old page left behind", () =>
    Effect.gen(function* () {
      yield* changeRows("supporters", { hasPatreonClanPage: true });
      yield* savePage("Owner");
      yield* connect("u2");
      yield* connect("u1");
      assert.strictEqual(yield* payer, "u1");
    }).pipe(withClan),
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

  it.effect("stay with the clan when who paid for it is gone", () =>
    Effect.gen(function* () {
      const { files } = yield* World;
      const players = yield* Players;
      yield* savePage("Owner", { logo: png(), banner: jpeg() });
      yield* setStatus("approved");
      yield* asRequest(players.remove(accountIdOf("Owner")));
      assert.isNull(yield* publicPage());
      assert.strictEqual(files.size, 2);
      const sql = yield* SqlClient.SqlClient;
      assert.deepStrictEqual(
        yield* sql`select patreon_user_id from clan_sponsors`,
        [{ patreonUserId: null }],
      );

      const { logo } = (yield* savePage("Deputy", { banner: null })).page;
      assert.isNotNull(yield* publicPage());
      assert.deepStrictEqual([...files.keys()], [`clan-images/${logo}`]);
    }).pipe(withClan),
  );
});
