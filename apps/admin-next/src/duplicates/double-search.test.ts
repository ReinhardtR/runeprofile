import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { AppRoute } from "../routes.ts";
import { accountIdOf } from "../testing/rows.ts";
import { json, later, refused, withApp } from "../testing/with-app.ts";

const { role } = HtmlLocator;
const button = (name: string | RegExp) => role("button", { name });
const soon = TestClock.adjust("1 second");

const SEARCH = "/duplicates/search";
const page = "/?show=activities";

const found = (username: string, ...ids: ReadonlyArray<string>) => ({
  accountId: accountIdOf(username),
  username,
  bannedName: null,
  accountType: 0,
  extra: ids.map((id) => ({
    id,
    type: "level_up",
    data: { name: "Attack", level: 50 },
  })),
  latestAt: "1969-12-31 10:00:00",
});

const step = (more: object = {}) => ({
  found: [],
  looked: 500,
  total: null,
  next: null,
  ...more,
});

const levelUp = (id: string, level: number, day: number, name = "Attack") => ({
  id,
  type: "level_up",
  data: { name, level },
  createdAt: `1969-12-${day} 10:00:00`,
});

describe("the search for double activities", () => {
  for (const url of ["/", page, "/player/Example", "/players"]) {
    it.effect(`doesn't start by itself on ${url}`, () =>
      withApp({ url }, ({ asked, play }) =>
        Effect.gen(function* () {
          yield* TestClock.adjust("10 minutes");
          yield* play.expect(role("link", { name: /^Waiting ?4$/ })).toExist();
          assert.notInclude(
            asked.map(({ path }) => path),
            SEARCH,
          );
        }),
      ),
    );
  }

  it.effect("takes one step after the other, stops, and goes on", () =>
    withApp(
      {
        url: page,
        answers: {
          [SEARCH]: later(1, step({ total: 1200, next: "a" })),
        },
      },
      ({ answers, asked, play }) =>
        Effect.gen(function* () {
          const steps = () =>
            asked.flatMap(({ body, path }) =>
              path === SEARCH ? [Reflect.get(Object(body), "after")] : [],
            );
          yield* play.click(button("Search"));
          yield* play.expect(Locator.text("Searching…")).toExist();
          yield* TestClock.adjust("900 millis");
          assert.deepStrictEqual(steps(), [null]);
          answers.set(
            SEARCH,
            later(1, step({ next: "b", found: [found("Example", "a2")] })),
          );
          yield* TestClock.adjust("100 millis");
          assert.deepStrictEqual(steps(), [null, "a"]);
          yield* play
            .expect(Locator.text("Looked at 500 of about 1,200 players"))
            .toExist();

          yield* play.click(button("Stop"));
          yield* play.expect(button("Stop")).toBeDisabled();
          yield* TestClock.adjust("10 seconds");
          assert.deepStrictEqual(steps(), [null, "a"]);
          yield* play
            .expect(button(/^Example has 1 double activity/))
            .toExist();

          answers.set(SEARCH, json(step({ looked: 200 })));
          yield* play.click(button("Go on"));
          yield* soon;
          assert.deepStrictEqual(steps(), [null, "a", "b"]);
          yield* play
            .expect(
              Locator.text("Looked at everyone who synced in the last 30 days"),
            )
            .toExist();
          yield* play.expect(button("Search")).toExist();
        }),
    ),
  );

  it.effect("selects what it counted, and not what is longer ago", () =>
    withApp(
      {
        url: page,
        answers: {
          [SEARCH]: json(step({ found: [found("Example", "a2")] })),
          "/duplicates/list": json([
            levelUp("a2", 98, 31),
            levelUp("a1", 98, 30),
            levelUp("old 2", 50, 11),
            levelUp("old 1", 50, 10),
          ]),
        },
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.click(button("Search"));
          yield* soon;
          yield* play.click(button(/^Example has 1 double activity/));
          yield* soon;
          yield* play.expect(button("Delete 1 activity")).toExist();
        }),
    ),
  );

  it.effect("keeps what it found, and where it was, when a step fails", () =>
    withApp(
      {
        url: page,
        answers: {
          [SEARCH]: later(
            1,
            step({ next: "a", found: [found("Example", "a2")] }),
          ),
        },
      },
      ({ answers, asked, play }) =>
        Effect.gen(function* () {
          yield* play.click(button("Search"));
          yield* TestClock.adjust("900 millis");
          answers.set(SEARCH, "broken");
          yield* TestClock.adjust("100 millis");
          yield* play
            .expect(
              Locator.text("The search stopped. The server didn't answer."),
            )
            .toExist();
          yield* play.expect(button(/^Example has/)).toExist();
          answers.set(SEARCH, json(step()));
          yield* play.click(button("Go on"));
          yield* soon;
          assert.deepStrictEqual(
            asked.findLast(({ path }) => path === SEARCH)?.body,
            { after: "a" },
          );
          yield* play.expect(Locator.text(/^The search stopped/)).toBeAbsent();
        }),
    ),
  );

  it.effect("goes on while you look at another page", () =>
    withApp(
      { url: page, answers: { [SEARCH]: later(1, step({ next: "a" })) } },
      ({ answers, play }) =>
        Effect.gen(function* () {
          const router = yield* Router.Router;
          yield* play.click(button("Search"));
          yield* router.navigate(AppRoute.Players.href());
          yield* play.expect(button("Stop")).toBeAbsent();
          answers.set(SEARCH, json(step({ found: [found("Example", "a2")] })));
          yield* soon;
          yield* router.navigate(AppRoute.Waiting.href());
          yield* play.expect(role("link", { name: /^Double ?1$/ })).toExist();
          yield* play.expect(role("link", { name: /^All ?4$/ })).toExist();
          yield* router.navigate(page);
          yield* play.expect(button(/^Example has/)).toExist();
        }),
    ),
  );
});

describe("cleaning up what the search found", () => {
  const NAMES = [found("Example", "b2"), found("Ex Iron", "b2")];
  const start = button("Delete the double activities of 2 players");
  const confirm = button("Yes, delete the double activities of 2 players");

  const cleanUp = (
    activities: ReadonlyArray<object>,
    players: ReadonlyArray<object> = NAMES,
  ) => ({
    url: page,
    answers: {
      [SEARCH]: json(step({ found: players })),
      "/duplicates/list": json(activities),
    },
  });

  it.effect("deletes what was counted, and nothing that came later", () =>
    withApp(
      cleanUp([
        levelUp("later", 60, 31),
        levelUp("b4", 60, 30),
        levelUp("b2", 50, 20),
        levelUp("b1", 50, 10),
      ]),
      ({ asked, play }) =>
        Effect.gen(function* () {
          yield* play.click(button("Search"));
          yield* play.click(start);
          yield* play.click(confirm);
          yield* soon;
          assert.deepStrictEqual(
            asked.flatMap(({ body, path }) =>
              path === "/activities/remove" ? [body] : [],
            ),
            NAMES.map(({ accountId, extra }) => ({
              accountId,
              activityIds: extra.map(({ id }) => id),
            })),
          );
          yield* play.expect(button(/^Example has/)).toBeAbsent();
        }),
    ),
  );

  const nineSkills = [
    "Attack",
    "Construction",
    "Defence",
    "Hitpoints",
    "Magic",
    "Prayer",
    "Ranged",
    "Smithing",
    "Strength",
  ].map((name, i) => levelUp(`n${i}`, 99, 20, name));
  const twice = [levelUp("b2", 50, 20), levelUp("b1", 50, 10)];

  const left = [
    [[...nineSkills, ...twice], /^Example got nine 99s in a day, so look/],
    [
      [{ ...levelUp("m1", 1, 20), type: "maxed", data: {} }, ...twice],
      /^Example was maxed, so look/,
    ],
  ] as const;
  for (const [activities, text] of left) {
    it.effect(`leaves someone alone: ${text}`, () =>
      withApp(cleanUp(activities), ({ done, play }) =>
        Effect.gen(function* () {
          yield* play.click(button("Search"));
          yield* play.click(start);
          yield* play.click(confirm);
          yield* soon;
          yield* play.expect(Locator.text(text)).toExist();
          assert.deepStrictEqual(done(), []);
        }),
      ),
    );
  }

  it.effect("leaves someone alone who has fewer of them by now", () =>
    withApp(
      cleanUp(twice, [
        found("Example", "b2", "gone"),
        found("Ex Iron", "b2", "gone"),
      ]),
      ({ done, play }) =>
        Effect.gen(function* () {
          yield* play.click(button("Search"));
          yield* play.click(start);
          yield* play.click(confirm);
          yield* soon;
          yield* play
            .expect(Locator.text(/^Ex Iron changed since the search/))
            .toExist();
          // Example was open, so its count was right.
          assert.deepStrictEqual(done(), ["/activities/remove"]);
        }),
    ),
  );

  it.effect("keeps who wasn't cleaned up in the list", () =>
    withApp(
      {
        ...cleanUp(twice),
        answers: {
          ...cleanUp(twice).answers,
          "/activities/remove": refused("Not there anymore."),
        },
      },
      ({ play }) =>
        Effect.gen(function* () {
          yield* play.click(button("Search"));
          yield* play.click(start);
          yield* play.click(confirm);
          yield* soon;
          yield* play
            .expect(Locator.text("Example: Not there anymore."))
            .toExist();
          yield* play.expect(button(/^Example has/)).toExist();
        }),
    ),
  );
});
