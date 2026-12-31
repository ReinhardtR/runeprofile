import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { nameClaim } from "./testing/example-answers.ts";
import { json, withApp } from "./testing/with-app.ts";

/** An address, and something that is only there once all of it is. */
const PAGES: ReadonlyArray<readonly [url: string, text: string | RegExp]> = [
  ["/", "Who is Ex Old?"],
  ["/?show=names", "Who is Ex Old?"],
  ["/?show=clan-pages", "Is this fine for The Pax?"],
  ["/?show=refused", "Does Ex Refused play the real game?"],
  ["/?show=items", "Change to 2"],
  ["/?show=activities", "Too many"],
  ["/player/Example", "Newest in the log"],
  ["/player/Example?tab=items", "2 different items, 2 in total"],
  ["/player/Example?tab=double", "Too many"],
  ["/player/Example?tab=clan", "See the members"],
  ["/players", /^Banned automatically/],
  ["/players?tab=refused", /^Tried on 2 days/],
  ["/players?tab=clan-pages", "Waits for you"],
  ["/clan/The%20Pax", "Owner"],
  ["/api-keys", "Example app"],
  ["/discord-preview?tab=presets", "One of each kind"],
  ["/nothing/here", "This page doesn't exist"],
];

for (const [url, text] of PAGES) {
  it.effect(`shows ${url}`, () =>
    withApp({ url }, (admin) =>
      Effect.gen(function* () {
        yield* admin.play.expect(Locator.text(text)).toExist();
        assert.deepStrictEqual(admin.done(), []);
      }),
    ),
  );
}

it.effect("says what didn't load, and tries again", () =>
  withApp(
    {
      url: "/?show=names",
      answers: { "/names": "broken", "/clan-pages": "broken" },
    },
    ({ answers, play }) =>
      Effect.gen(function* () {
        const problem = Locator.text(/^Names didn't load/);
        yield* play.expect(problem).toExist();
        yield* play.expect(Locator.text(/^Clan pages didn't/)).toBeAbsent();
        answers.set("/names", json([nameClaim("Ex Iron", "Ex Old")]));
        yield* play.click(HtmlLocator.role("button", { name: "Try again" }));
        yield* play.expect(problem).toBeAbsent();
        yield* play.expect(Locator.text("Who is Ex Old?")).toExist();
      }),
  ),
);
