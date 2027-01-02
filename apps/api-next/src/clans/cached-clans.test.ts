import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";

import { emptyEdgeCache } from "../recordings/testing/world.ts";
import { Api, newBrowser } from "../testing/browser.ts";
import { applyRoster, insertCompetition } from "../testing/competitions.ts";
import {
  accountIdOf,
  insertClan,
  insertLook,
  insertMember,
} from "../testing/rows.ts";

const PATHS = [
  "/clans/The%20Pax",
  "/clans/The%20Pax/members",
  "/clans/The%20Pax/without-profile",
  "/clans/The%20Pax/moments",
  "/clans/The%20Pax/activities",
  "/clans/The%20Pax/competitions",
  "/v1/clans/The%20Pax",
  "/v1/clans/The%20Pax/highlights",
  "/v1/clans/The%20Pax/activities",
  "/search/clan-list",
  "/search/supporting-clans",
  "/search/clans-and-groups?q=The",
  "/metrics/example-clan",
];

/** The longest that anyone keeps an answer. */
const secondsIn = (control: string | null) =>
  Math.max(0, ...(control?.match(/\d+/g) ?? []).map(Number));

it.live("a clan that lost its name shows for a minute at most", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const browser = yield* newBrowser;
    const fill = Effect.fnUntraced(function* (owner: string) {
      const clanId = yield* insertClan(owner);
      yield* insertLook(owner, {
        links: { website: `https://${owner.toLowerCase()}.com/` },
      });
      yield* applyRoster(clanId, [`${owner} friend`]);
      return yield* insertCompetition(clanId, { title: `Race of ${owner}` });
    });
    for (const name of ["Zed", "Alice"]) {
      yield* insertMember(name);
      yield* insert("supporters", {
        accountId: accountIdOf(name),
        hasFreeClanPerks: true,
      });
    }
    const competition = `/competitions/${yield* fill("Zed")}`;
    /** Where something shows that only the clan of Zed has. */
    const showing = Effect.map(
      Effect.forEach([...PATHS, competition], (path) =>
        Effect.map(browser.get(path), ({ body, headers }) => ({
          path,
          seconds: secondsIn(headers.get("cache-control")),
          isOfZed: /zed\.com|Race of Zed|Zed friend/.test(JSON.stringify(body)),
        })),
      ),
      (answers) =>
        answers.flatMap(({ path, seconds, isOfZed }) =>
          isOfZed ? [[path, seconds]] : [],
        ),
    );
    const cached = [
      ["/clans/The%20Pax/competitions", 60],
      ["/v1/clans/The%20Pax", 60],
      [competition, 60],
    ];
    assert.sameDeepMembers(yield* showing, [
      ...cached,
      ["/clans/The%20Pax", 0],
      ["/clans/The%20Pax/without-profile", 0],
    ]);

    yield* sql`update clans set name_lost_at = now()`;
    yield* fill("Alice");
    assert.deepStrictEqual(yield* showing, cached);
    emptyEdgeCache();
    assert.deepStrictEqual(yield* showing, []);
  }).pipe(Effect.provide(Api.layer)),
);
