import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { beforeEach } from "vitest";

import { insert } from "@runeprofile/database/testing";

import { PER_MINUTE_KEY } from "../hiscores/checks-per-minute.ts";
import {
  hitRateLimit,
  setInKv,
  startOver,
  takeNotes,
} from "../recordings/testing/world.ts";
import { Api, codeOf, logIn, newBrowser } from "../testing/browser.ts";
import {
  inHours,
  insertCompetition,
  insertCompetitor,
} from "../testing/competitions.ts";
import {
  accountIdOf,
  insertClan,
  insertMember,
  insertStaff,
} from "../testing/rows.ts";

const plan = (columns: object = {}) => ({
  title: " Example ",
  metrics: ["Attack"],
  startsAt: null,
  endsAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  ...columns,
});

/** Alice has the clan, Bob is staff, and Carol a member. */
const withClan = <A, E, R>(test: (clanId: number) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    yield* insertMember("Alice", { clanRank: 126 });
    yield* insertMember("Bob");
    yield* insertMember("Carol");
    const clanId = yield* insertClan("Alice");
    yield* insertStaff("Bob", clanId);
    setInKv(PER_MINUTE_KEY, "60");
    return yield* test(clanId);
  }).pipe(Effect.provide(Api.layer));

beforeEach(startOver);

describe("reading competitions", () => {
  const withPages = <A, E, R>(
    test: (paths: ReadonlyArray<string>) => Effect.Effect<A, E, R>,
  ) =>
    withClan(
      Effect.fnUntraced(function* (clanId) {
        const id = yield* insertCompetition(clanId);
        for (const player of ["Alice", "Bob", "Carol"]) {
          yield* insertCompetitor(id, player, [[0], [100]]);
        }
        return yield* test([
          `/competitions/${id}`,
          "/clans/The%20Pax/competitions",
        ]);
      }),
    );

  it.live("keeps one answer, whatever else is in the address", () =>
    withPages(
      Effect.fnUntraced(function* (paths) {
        const api = yield* Api;
        for (const path of paths) {
          takeNotes();
          const { body } = yield* api.send(path);
          assert.include(takeNotes(), "edge cache put");
          for (const more of ["?limit=1", "?limit=7", "?a=b", "?limit=x"]) {
            const answer = yield* api.send(`${path}${more}`);
            assert.strictEqual(answer.status, 200, more);
            assert.deepStrictEqual(answer.body, body, more);
            assert.notInclude(takeNotes(), "edge cache put", more);
          }
        }
      }),
    ),
  );

  it.live("keeps the pages apart", () =>
    withPages(
      Effect.fnUntraced(function* (paths) {
        const api = yield* Api;
        for (const path of paths) {
          yield* api.send(path);
          takeNotes();
          yield* api.send(`${path}?direction=prev`);
          assert.include(takeNotes(), "edge cache put");
          const { status } = yield* api.send(`${path}?cursor=made-up`);
          assert.strictEqual(status, 400);
        }
      }),
    ),
  );

  it.live("is refused to who asks too much, and never to our website", () =>
    withPages(
      Effect.fnUntraced(function* (paths) {
        const api = yield* Api;
        hitRateLimit();
        for (const path of paths) {
          const headers = { "cf-connecting-ip": "192.0.2.1" };
          const { status } = yield* api.send(path, { headers });
          assert.strictEqual(status, 429, path);
          assert.strictEqual((yield* api.send(path)).status, 200, path);
        }
      }),
    ),
  );
});

describe("managing competitions", () => {
  it.live("goes from making one to cancelling it", () =>
    withClan(
      Effect.fnUntraced(function* () {
        const bob = yield* logIn("Bob");
        const username = "Bob";
        const path = "/customize/competitions";
        const made = yield* bob.post(path, { username, ...plan() });
        assert.strictEqual(made.status, 200);
        assert.deepInclude(made.body, { title: "Example", status: "running" });
        const own = `${path}/${made.body.id}`;

        const changed = yield* bob.post(own, {
          username,
          ...plan({ title: "Race" }),
        });
        assert.deepInclude(changed.body, { title: "Race" });
        yield* bob.post(`${own}/players`, {
          username,
          player: "Carol",
          isRemoved: true,
        });
        // The clan changed only these since it was claimed.
        const sql = yield* SqlClient.SqlClient;
        yield* sql`update accounts set clan_name = 'THE PAX'`;
        const { headers, body } = yield* bob.get(own);
        assert.strictEqual(headers.get("cache-control"), "no-store");
        assert.deepInclude(body, { username, removed: ["Carol"] });
        assert.deepInclude(body.competition, { clanName: "The Pax", total: 2 });

        yield* bob.post(`${own}/delete`, { username });
        const list = yield* bob.get(path);
        assert.deepInclude(list.body, {
          username,
          isPaused: false,
          open: [],
          ended: [],
        });
        assert.isNull((yield* bob.get(own)).body);

        setInKv(PER_MINUTE_KEY, null);
        assert.isTrue((yield* bob.get(path)).body.isPaused);
        assert.deepStrictEqual(
          codeOf(yield* bob.post(path, { username, ...plan() })),
          [409, "CompetitionsPaused"],
        );
      }),
    ),
  );

  it.live("needs a login of someone who runs the clan", () =>
    withClan(
      Effect.fnUntraced(function* (clanId) {
        const id = yield* insertCompetition(clanId);
        const own = `/customize/competitions/${id}`;
        const attempts = (
          browser: Effect.Success<typeof newBrowser>,
          username: string,
        ) =>
          Effect.forEach(
            [
              ["/customize/competitions", plan()],
              [own, plan()],
              [`${own}/delete`, {}],
              [`${own}/players`, { player: "Carol", isRemoved: true }],
            ] as const,
            ([path, body]) =>
              Effect.map(
                browser.post(path, {
                  username,
                  // Who knows an id still can't do anything with it.
                  id: accountIdOf("Alice"),
                  ...body,
                }),
                codeOf,
              ),
          );
        const everyTime = (answer: unknown) => [answer, answer, answer, answer];

        const nobody = yield* newBrowser;
        const carol = yield* logIn("Carol");
        const bob = yield* logIn("Bob");
        assert.deepStrictEqual(
          yield* attempts(nobody, "Alice"),
          everyTime([401, "NotLoggedIn"]),
        );
        assert.deepStrictEqual(
          yield* attempts(carol, "Carol"),
          everyTime([403, "NotClanStaff"]),
        );
        assert.deepStrictEqual(
          yield* attempts(bob, "Alice"),
          everyTime([409, "OtherProfile"]),
        );
        const members = "/customize/clan/members";
        assert.deepStrictEqual(codeOf(yield* nobody.get(members)), [
          401,
          "NotLoggedIn",
        ]);
        assert.deepStrictEqual(codeOf(yield* carol.get(members)), [
          403,
          "NotClanStaff",
        ]);
        const { headers, body } = yield* bob.get(members);
        assert.strictEqual(headers.get("cache-control"), "no-store");
        assert.lengthOf(body.members, 3);
        for (const name of ["Alice", "Bob", "Carol"]) {
          assert.notInclude(JSON.stringify(body), accountIdOf(name));
        }
        for (const browser of [nobody, carol]) {
          for (const path of ["/customize/competitions", own]) {
            const { status, body } = yield* browser.get(path);
            assert.deepStrictEqual([status, body], [200, null]);
          }
        }
      }),
    ),
  );

  it.live("tells only staff who changed their name since they came in", () =>
    withClan(
      Effect.fnUntraced(function* (clanId) {
        const id = yield* insertCompetition(clanId);
        for (const name of ["Alice", "Bob", "Carol"]) {
          yield* insertCompetitor(id, name, [[1], [5]]);
        }
        for (const [hours, name, oldName, newName] of [
          [-30, "Alice", "Long ago", "Alice"],
          [-20, "Carol", "Dora", "Between"],
          [-10, "Carol", "Between", "Carol"],
          [-20, "Bob", "Bob", "Away"],
          [-10, "Bob", "Away", "Bob"],
        ] as const) {
          yield* insert("name_changes", {
            accountId: accountIdOf(name),
            oldName,
            newName,
            changedAt: yield* inHours(hours),
          });
        }
        const bob = yield* logIn("Bob");
        const own = yield* bob.get(`/customize/competitions/${id}`);
        assert.deepStrictEqual(
          own.body.competition.players.map(
            (player: { username: string; formerName: string | null }) => [
              player.username,
              player.formerName,
            ],
          ),
          [
            ["Alice", null],
            ["Bob", null],
            ["Carol", "Dora"],
          ],
        );
        const api = yield* Api;
        const { body } = yield* api.send(`/competitions/${id}`);
        assert.lengthOf(body.players, 3);
        assert.notInclude(JSON.stringify(body), "former");
        assert.notInclude(JSON.stringify(body), "Dora");
      }),
    ),
  );

  it.live("shows staff nothing of another clan", () =>
    withClan(
      Effect.fnUntraced(function* () {
        const other = yield* insertClan(null, "Other");
        const id = yield* insertCompetition(other);
        const bob = yield* logIn("Bob");
        assert.isNull((yield* bob.get(`/customize/competitions/${id}`)).body);
      }),
    ),
  );

  it.live("takes no plan that can't be", () =>
    withClan(
      Effect.fnUntraced(function* () {
        const bob = yield* logIn("Bob");
        for (const wrong of [
          { title: "  " },
          { title: "a".repeat(41) },
          { title: "\u202eexample" },
          { metrics: [] },
          { metrics: ["Attack", "Zulrah"] },
          { metrics: ["Attack", "Attack"] },
          { metrics: ["Something"] },
          { endsAt: "tomorrow" },
        ]) {
          const { status } = yield* bob.post("/customize/competitions", {
            username: "Bob",
            ...plan(wrong),
          });
          assert.strictEqual(status, 400, JSON.stringify(wrong));
        }
      }),
    ),
  );
});

describe("reading competitions", () => {
  it.live("is for everyone, and without ids of accounts", () =>
    withClan(
      Effect.fnUntraced(function* (clanId) {
        const api = yield* Api;
        const id = yield* insertCompetition(clanId);
        yield* insertCompetitor(id, "Carol", [[1], [5]]);
        const list = yield* api.send("/clans/the%20pax/competitions");
        assert.deepInclude(list.body.open[0], { id, title: "Example" });
        assert.deepInclude(list.body.open[0].leaders[0], {
          username: "Carol",
          gained: 4,
        });
        const one = yield* api.send(`/competitions/${id}`);
        assert.include(one.headers.get("cache-control"), "s-maxage=60");
        assert.deepInclude(one.body.players[0], { username: "Carol", rank: 1 });
        for (const { body } of [list, one]) {
          assert.notInclude(JSON.stringify(body), accountIdOf("Carol"));
        }
        for (const path of ["0", "99", "2147483648", "x"]) {
          const { status } = yield* api.send(`/competitions/${path}`);
          assert.include([400, 404], status);
        }
      }),
    ),
  );
});
