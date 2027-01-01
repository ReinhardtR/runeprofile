import { assert, it } from "@effect/vitest";
import { Effect, Record } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { exampleAnswers, nameClaim } from "./testing/example-answers.ts";
import { json, withApp } from "./testing/with-app.ts";

/** An address, and something that is only there once all of it is. */
const PAGES: ReadonlyArray<readonly [url: string, text: string | RegExp]> = [
  ["/", "Who is Ex Old?"],
  ["/?show=names", "Who is Ex Old?"],
  ["/?show=clan-claims", "Who owns The Pax?"],
  ["/?show=clan-pages", "Is this fine for The Pax?"],
  ["/?show=refused", "Does Ex Refused play the real game?"],
  ["/?show=items", "Last announced"],
  ["/?show=activities", "Press Search to look for what is double"],
  ["/player/Example", "Newest in the log"],
  ["/player/Example?tab=items", "2 different items, 2 in total"],
  ["/player/Example?tab=double", "Delete 1 activity"],
  ["/player/Example?tab=clan", "See the clan"],
  ["/players", /^Banned automatically/],
  ["/players?tab=let-in", /^They were refused before/],
  ["/players?tab=clans", /^Clans that you blocked/],
  ["/players?tab=clan-pages", /^What owners and staff put/],
  ["/clan/The%20Pax", "Who runs it"],
  ["/api-keys", "Example app"],
  ["/discord-preview?tab=presets", "One of each kind"],
  ["/nothing/here", "This page doesn't exist"],
];

for (const [url, text] of PAGES) {
  it.effect(`shows ${url}`, () =>
    withApp({ url }, (admin) =>
      Effect.gen(function* () {
        yield* admin.play.expect(Locator.text(text)).toExist();
        assert.match(
          admin.play.root.head().title ?? "",
          /^.+ · RuneProfile admin$/,
        );
        assert.deepStrictEqual(admin.done(), []);
      }),
    ),
  );
}

it.effect("says in the top bar where you are, and only when you are", () =>
  Effect.gen(function* () {
    const link = HtmlLocator.role("link", { name: "Decided" });
    for (const [url, current] of [
      ["/players", "page"],
      ["/player/Example", false],
    ] as const) {
      yield* withApp({ url }, ({ play }) =>
        play.expect(link).toHaveAttribute("aria-current", current),
      );
    }
  }),
);

const everythingIsBroken = Record.map(exampleAnswers, () => "broken" as const);

for (const [url] of PAGES.filter(
  ([url]) => !/nothing|presets|activities/.test(url),
)) {
  it.effect(`still shows ${url} when nothing answers, and tries again`, () =>
    withApp({ url, answers: everythingIsBroken }, ({ answers, play }) =>
      Effect.gen(function* () {
        const problem = Locator.text(/The server didn't answer\.$/);
        yield* play.expect(problem).toExist();
        for (const [path, answer] of Object.entries(exampleAnswers)) {
          answers.set(path, json(answer));
        }
        yield* play.click(HtmlLocator.role("button", { name: "Try again" }));
        yield* TestClock.adjust("1 second");
        yield* play.expect(problem).toBeAbsent();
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
