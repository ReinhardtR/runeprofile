import { assert, it } from "@effect/vitest";
import { Effect, Record } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import {
  candidate,
  exampleAnswers,
  nameClaim,
} from "./testing/example-answers.ts";
import { accountIdOf } from "./testing/rows.ts";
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
  ["/players?tab=clans-given", /^These clans went to/],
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

/** Of a list, where each has an id or a name of its own. */
const twoOf = (path: string, more: object) => {
  const list = exampleAnswers[path] as ReadonlyArray<object>;
  return [...list, ...list.map((one) => ({ ...one, ...more }))];
};
const other = { accountId: accountIdOf("Other"), username: "Other" };
const [waiting] = exampleAnswers["/clan-pages"] as ReadonlyArray<object>;
const severalOfEach = {
  "/competitions/list": json(
    twoOf("/competitions/list", { id: 2, title: "Ex Other", maker: null }),
  ),
  "/clan-owners/find": json({
    ...(exampleAnswers["/clan-owners/find"] as object),
    candidates: [candidate, { ...candidate, ...other }],
  }),
  "/clan-owners/list-given": json(
    twoOf("/clan-owners/list-given", { clanId: 30, name: "Other" }),
  ),
  "/clan-owners/list-nameless": json(
    twoOf("/clan-owners/list-nameless", { clanId: 40, owner: null }).slice(
      0,
      3,
    ),
  ),
  "/clan-pages": json([
    { ...waiting, isChange: true },
    { ...waiting, id: 2, status: "approved" },
    { ...waiting, id: 3, clanId: 3, status: "blocked", clanName: "Other" },
  ]),
};

for (const [url, role, name, count] of [
  ["/clan/The%20Pax", "button", /^Delete Ex/, 2],
  ["/clan/The%20Pax", "button", /^Make .* the owner$/, 2],
  [
    "/clan/The%20Pax",
    "button",
    /^(Approve|Turn down|Take down) the (change|page) of/,
    3,
  ],
  ["/player/Example?tab=clan", "button", /^(Approve|Take down) the/, 2],
  ["/players?tab=clans", "button", /^Give the .*Ex Free back$/, 2],
  ["/players?tab=clans-given", "button", /^Take .* back/, 2],
  ["/players?tab=clan-pages", "button", /^(Take down|Allow)/, 2],
  ["/?show=clan-pages", "button", /^The Pax changed its page/, 1],
] as const) {
  it.effect(`shows at ${url} several of ${name}`, () =>
    withApp({ url, answers: severalOfEach }, ({ play }) =>
      play.expect(HtmlLocator.role(role, { name })).toHaveCount(count),
    ),
  );
}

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
