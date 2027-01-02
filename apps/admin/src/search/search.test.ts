import { assert, describe, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator, type Play } from "effect/ui/testing";

import { account, refusedProfile } from "../testing/example-answers.ts";
import { json, later, withApp } from "../testing/with-app.ts";

const { role } = HtmlLocator;
const field = role("combobox", {
  name: "Find a player, clan, page or account ID",
});
const option = (name: string | RegExp) => role("option", { name });
const players = (count: number) =>
  Array.makeBy(count, (i) => account(`Ex ${i + 1001}`));
const soon = TestClock.adjust("1 second");

const searching = <A, E>(
  term: string,
  test: Parameters<typeof withApp<A, E>>[1],
  answers: Parameters<typeof withApp<A, E>>[0]["answers"] = {},
) =>
  withApp<A, E | Play.StepError>({ url: "/icons", answers }, (admin) =>
    Effect.gen(function* () {
      yield* admin.play.click(
        role("button", { name: /^Find a player or clan/ }),
      );
      yield* admin.play.click(field);
      yield* admin.play.type(field, term);
      yield* soon;
      return yield* test(admin);
    }),
  );

describe("search", () => {
  it.effect("goes to the first player with Enter", () =>
    searching("ex", ({ asked, play, url }) =>
      Effect.gen(function* () {
        assert.deepStrictEqual(
          asked.find(({ path }) => path === "/accounts/search")?.body,
          { term: "ex", limit: 9 },
        );
        yield* play.press("Enter");
        yield* soon;
        assert.strictEqual(url(), "/player/Example");
        yield* play.expect(role("dialog")).toBeAbsent();
      }),
    ),
  );

  it.effect("finds clans, pages and who has no profile too", () =>
    searching(
      "ban",
      ({ play, url }) =>
        Effect.gen(function* () {
          yield* play.expect(option(/^Ex Banned/)).toExist();
          yield* play.expect(option(/^The Ban/)).toExist();
          yield* play.click(option("Banned players"));
          yield* soon;
          assert.strictEqual(url(), "/players");
        }),
      { "/clans/search": json([{ name: "The Ban", memberCount: 5 }]) },
    ),
  );

  it.effect("says when there are more, and shows them on request", () =>
    searching(
      "ex",
      ({ answers, asked, play, url }) =>
        Effect.gen(function* () {
          const more = option("Show more players");
          yield* play.expect(option(/Ex 1008The Pax$/)).toExist();
          yield* play.expect(option(/Ex 1009The Pax$/)).toBeAbsent();
          yield* play.expect(option(/^Show more clans/)).toBeAbsent();
          answers.set("/accounts/search", json(players(100)));
          yield* play.click(more);
          yield* soon;
          assert.deepStrictEqual(
            asked.findLast(({ path }) => path === "/accounts/search")?.body,
            { term: "ex", limit: 101 },
          );
          yield* play.expect(field).toHaveValue("ex");
          yield* play.expect(option(/Ex 1100The Pax$/)).toExist();
          yield* play.expect(more).toBeAbsent();
          yield* play.expect(Locator.text("Players")).toExist();
          assert.strictEqual(url(), "/icons");

          answers.set("/accounts/search", json(players(101)));
          yield* play.type(field, "ex 1");
          yield* soon;
          yield* play.expect(option(/Ex 1009The Pax$/)).toBeAbsent();
          yield* play.click(more);
          yield* soon;
          yield* play.expect(option(/Ex 1101The Pax$/)).toBeAbsent();
          yield* play.expect(Locator.text("Players, the first 100")).toExist();
        }),
      { "/accounts/search": json(players(9)) },
    ),
  );

  it.effect("shows more of who has no profile too", () =>
    searching(
      "nobody",
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.expect(option(/Nobody 8/)).toExist();
          yield* play.expect(option(/Nobody 9/)).toBeAbsent();
          yield* play.click(option("Show more names"));
          yield* play.expect(option(/Nobody 12/)).toExist();
          yield* play.expect(option("Show more names")).toBeAbsent();
        }),
      {
        "/bans/refused": json(
          Array.makeBy(12, (i) => ({
            ...refusedProfile,
            username: `Nobody ${i + 1}`,
          })),
        ),
      },
    ),
  );

  /** Each takes a second, so that the last answer is still on the screen. */
  const slowly = {
    "/accounts/search": (body: unknown) => {
      const term = `${Reflect.get(Object(body), "term")}`;
      const names = ["Ex 1", "Ex 2", "Ex I", "Ex Iron", "Ex Ironman"];
      // No more than two of them fit in an answer.
      const found = names
        .filter((name) => name.toLowerCase().includes(term))
        .slice(0, 2);
      return later(
        1,
        found.map((name) => account(name)),
      );
    },
  };
  const late = Effect.repeat(soon, { times: 2 });

  it.effect("only shows who fits what is typed by now", () =>
    searching(
      "ex",
      ({ play }) =>
        Effect.gen(function* () {
          yield* late;
          yield* play.expect(option(/Ex 1The Pax$/)).toExist();
          yield* play.type(field, "ex 2");
          yield* play.expect(option(/Ex 1The Pax$/)).toBeAbsent();
          yield* play.expect(option(/Ex 2The Pax$/)).toExist();
          yield* play.type(field, "ex iron");
          yield* play.expect(role("option")).toHaveCount(0);
          yield* play.expect(Locator.text("Searching…")).toExist();
          yield* late;
          yield* play.expect(role("option")).toHaveCount(2);
        }),
      slowly,
    ),
  );

  it.effect("waits for the answer when Enter comes first", () =>
    searching(
      "ex",
      ({ play, url }) =>
        Effect.gen(function* () {
          yield* late;
          yield* play.type(field, "ex i");
          yield* late;
          yield* play.expect(option(/Ex IronThe Pax$/)).toExist();
          yield* play.expect(option(/Ex 1The Pax$/)).toBeAbsent();
          yield* play.type(field, "ex iron");
          yield* play.press("Enter");
          yield* soon;
          assert.strictEqual(url(), "/icons");
          yield* late;
          yield* play.expect(role("dialog")).toBeAbsent();
          assert.strictEqual(url(), "/player/Ex%20Iron");
        }),
      slowly,
    ),
  );

  it.effect("forgets Enter when the text changes, or the answer fails", () =>
    searching(
      "ex",
      ({ answers, play, url }) =>
        Effect.gen(function* () {
          yield* play.type(field, "ex i");
          yield* play.press("Enter");
          yield* play.type(field, "ex iron");
          yield* late;
          yield* play.expect(option(/Ex IronThe Pax$/)).toExist();
          assert.strictEqual(url(), "/icons");

          answers.set("/accounts/search", "broken");
          yield* play.type(field, "ex 2");
          yield* play.press("Enter");
          yield* late;
          yield* play.expect(role("alert")).toExist();
          answers.set("/accounts/search", json([account("Ex 2")]));
          yield* play.type(field, "ex 2 ");
          yield* play.type(field, "ex 2");
          yield* late;
          yield* play.expect(role("dialog")).toExist();
          assert.strictEqual(url(), "/icons");
        }),
      slowly,
    ),
  );

  it.effect("goes at once to who was picked with the arrow keys", () =>
    searching(
      "ex",
      ({ play, url }) =>
        Effect.gen(function* () {
          yield* late;
          yield* play.type(field, "ex ");
          yield* play.press("ArrowDown");
          yield* play.press("Enter");
          yield* play.expect(role("dialog")).toBeAbsent();
          assert.strictEqual(url(), "/player/Ex%202");
        }),
      slowly,
    ),
  );

  it.effect("asks nothing for an empty field, and starts empty", () =>
    searching("ex", ({ asked, play }) =>
      Effect.gen(function* () {
        yield* play.press("k", { ctrl: true });
        yield* soon;
        yield* play.expect(role("dialog")).toBeAbsent();
        const before = asked.length;
        yield* play.press("k", { ctrl: true });
        yield* soon;
        yield* play.expect(field).toHaveValue("");
        yield* play.expect(option("API keys")).toExist();
        yield* play.expect(option(/Example/)).toBeAbsent();
        assert.strictEqual(asked.length, before);
      }),
    ),
  );
});
