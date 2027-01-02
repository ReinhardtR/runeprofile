import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { insert } from "@runeprofile/database/testing";

import { changesOf } from "../testing/changes.ts";
import { refuse } from "../testing/refuse.ts";
import { accountIdOf, insertAccount } from "../testing/rows.ts";
import { withApp } from "../testing/with-app.ts";
import { type Worker, withWorker } from "../testing/worker.ts";
import type { SeenCompetition } from "./competitions-api.ts";

type Client = Worker["Service"]["client"];

const START = "2026-01-01 00:00:00.123456";

/** Two of The Pax, and one of another clan. Alice made them. */
const insertCompetitions = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* insertAccount("Alice");
  yield* insert("clans", [{ name: "The Pax" }, { name: "Other" }]);
  for (const [clanName, title, stage, endsAt] of [
    ["The Pax", "First", "ended", "2026-01-02 00:00:00"],
    ["The Pax", "Second", "two_hours_left", "2026-01-09 00:00:00"],
    ["Other", "Third", "planned", "2026-01-09 00:00:00"],
  ]) {
    yield* sql`
      with made as (
        insert into competitions
          (clan_id, title, metrics, starts_at, ends_at, stage, created_by)
        select
          id, ${title}, array[1], ${START}::timestamp, ${endsAt}::timestamp,
          ${stage}, ${accountIdOf("Alice")}
        from clans where name = ${clanName}
        returning id
      )
      insert into competition_players
        (competition_id, name_key, username, counts_from, start_totals, totals)
      select made.id, name, name, now(), array[1], array[2]
      from made, unnest(array['alice', 'bob']) as name
    `;
  }
});

const list = (client: Client, name = "THE PAX") =>
  client.competitions.list({ payload: { name } });

const seenAs = Effect.fnUntraced(function* (client: Client, title: string) {
  const found = (yield* list(client)).find((one) => one.title === title);
  const { endsAt, id, startsAt } = yield* Effect.fromNullishOr(found).pipe(
    Effect.orDie,
  );
  return { id, clanName: "The Pax", title, startsAt, endsAt };
});

describe("the competitions of a clan", () => {
  it.live("are listed for that clan only, the last one first", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertCompetitions;
        assert.deepStrictEqual(
          (yield* list(client)).map(
            ({ maker, playerCount, startsAt, status, title }) => [
              title,
              status,
              String(startsAt),
              playerCount,
              maker?.username,
            ],
          ),
          [
            ["Second", "running", START, 2, "Alice"],
            ["First", "ended", START, 2, "Alice"],
          ],
        );
        assert.deepStrictEqual(yield* list(client, "Nothing"), []);
      }),
    ),
  );

  it.live("are deleted once, with their players, as they were seen", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* insertCompetitions;
        const remove = (payload: SeenCompetition) =>
          client.competitions.delete({ payload });
        const old = yield* seenAs(client, "First");
        yield* sql`
          update competitions set ends_at = ends_at + interval '1 hour'
          where title = 'First'
        `;
        const seen = yield* seenAs(client, "First");
        for (const late of [
          old,
          { ...seen, title: "Another title" },
          { ...seen, clanName: "Other" },
          { ...seen, id: 0 },
        ]) {
          const { changes, result } = yield* changesOf(
            Effect.flip(remove(late)),
          );
          assert.include(result.message, "Nothing was deleted.");
          assert.deepStrictEqual(changes, {});
        }

        const { changes, result } = yield* changesOf(
          Effect.all(
            [Effect.result(remove(seen)), Effect.result(remove(seen))],
            {
              concurrency: "unbounded",
            },
          ),
        );
        assert.sameMembers(
          result.map(({ _tag }) => _tag),
          ["Success", "Failure"],
        );
        const { competition_players, competitions, ...others } = changes;
        assert.deepStrictEqual(others, {});
        assert.deepStrictEqual(
          competitions?.went.map(({ id }) => id),
          [seen.id],
        );
        assert.deepStrictEqual(competitions?.came, []);
        assert.deepStrictEqual(
          competition_players?.went.map((row) => row["competition_id"]),
          [seen.id, seen.id],
        );
        assert.deepStrictEqual(competition_players?.came, []);
      }),
    ),
  );

  it.live("stay whole when deleting one fails halfway", () =>
    withWorker(({ client }) =>
      Effect.gen(function* () {
        yield* insertCompetitions;
        const payload = yield* seenAs(client, "Second");
        yield* refuse("competition_players", "delete");
        const { changes } = yield* changesOf(
          Effect.exit(client.competitions.delete({ payload })),
        );
        assert.deepStrictEqual(changes, {});
      }),
    ),
  );
});

it.effect("a competition is deleted after a question, as it was shown", () =>
  withApp({ url: "/clan/The%20Pax" }, ({ asked, done, play }) =>
    Effect.gen(function* () {
      const button = (name: string) => HtmlLocator.role("button", { name });
      yield* play.click(button("Delete Ex Race"));
      yield* play
        .expect(Locator.text(/is gone for good, with the results of 5 players/))
        .toExist();
      assert.deepStrictEqual(done(), []);
      yield* play.click(button("Yes, delete"));
      yield* TestClock.adjust("1 second");
      assert.deepStrictEqual(done(), ["/competitions/delete"]);
      assert.deepStrictEqual(
        asked.find(({ path }) => path === "/competitions/delete")?.body,
        {
          id: 1,
          clanName: "The Pax",
          title: "Ex Race",
          startsAt: "1969-12-30 12:00:00",
          endsAt: "1970-01-05 12:00:00",
        },
      );
      yield* play.expect(Locator.text("Deleted Ex Race")).toExist();
    }),
  ),
);
