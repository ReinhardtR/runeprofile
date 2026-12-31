import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";
import type { Play } from "effect/ui/testing";

import { withApp } from "../testing/with-app.ts";

const { role } = HtmlLocator;
const field = role("combobox", {
  name: "Find a player, clan, page or account ID",
});
const option = (name: string | RegExp) => role("option", { name });
const soon = TestClock.adjust("1 second");

const searching = <A, E>(
  term: string,
  test: Parameters<typeof withApp<A, E>>[1],
) =>
  withApp<A, E | Play.StepError>({ url: "/icons" }, (admin) =>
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
          { term: "ex" },
        );
        yield* play.press("Enter");
        yield* soon;
        assert.strictEqual(url(), "/player/Example");
        yield* play.expect(role("dialog")).toBeAbsent();
      }),
    ),
  );

  it.effect("finds clans, pages and who has no profile too", () =>
    searching("ban", ({ play, url }) =>
      Effect.gen(function* () {
        yield* play.expect(option(/^Ex Banned/)).toExist();
        yield* play.expect(option(/^The Pax/)).toExist();
        yield* play.click(option("Banned players"));
        yield* soon;
        assert.strictEqual(url(), "/players");
      }),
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
