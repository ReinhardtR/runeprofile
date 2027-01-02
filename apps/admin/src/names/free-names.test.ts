import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { nameClaim } from "../testing/example-answers.ts";
import { accountIdOf } from "../testing/rows.ts";
import { json, later, withApp } from "../testing/with-app.ts";

const { role } = HtmlLocator;
const button = (name: string) => role("button", { name });
const soon = TestClock.adjust("1 second");
const start = button("Give free names");
const tick = (name: string) => role("checkbox", { name });

const idIn = (body: unknown): unknown => Reflect.get(Object(body), "accountId");

const fits = (claimant: string, holder: string) => ({
  hiscores: "known",
  claimant: { totalLevel: 2000, fit: claimant },
  holder: { totalLevel: 1000, fit: holder },
});

const claims = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    nameClaim(`Ex ${String.fromCharCode(65 + i)}`, `Name ${i + 1}`),
  );

describe("giving free names", () => {
  it.effect(
    "ticks what the hiscores agree with, and gives what is ticked",
    () =>
      withApp(
        {
          url: "/?show=names",
          answers: {
            "/names": json([
              nameClaim("Ex Iron", "Ex Old"),
              nameClaim("Ex Ultimate", "Ex Gone"),
              nameClaim("Ex Maxed", "Ex New"),
            ]),
            "/names/check": (body) =>
              idIn(body) === accountIdOf("Ex Iron")
                ? json(fits("mismatch", "match"))
                : idIn(body) === accountIdOf("Ex Maxed")
                  ? "broken"
                  : json(fits("match", "mismatch")),
          },
        },
        ({ asked, done, play }) =>
          Effect.gen(function* () {
            yield* play.click(start);
            yield* soon;
            for (const [name, isTicked, tag] of [
              ["Give Ex Old to Ex Iron", false, "Is Ex Old's"],
              ["Give Ex Gone to Ex Ultimate", true, "Free"],
              ["Give Ex New to Ex Maxed", false, "Couldn't check"],
            ] as const) {
              yield* play.expect(tick(name)).toBeChecked(isTicked);
              yield* play.expect(Locator.text(tag)).toExist();
            }
            yield* play
              .expect(role("dialog", { name: "Give 1 name?" }))
              .toExist();

            yield* play.click(tick("Give Ex Gone to Ex Ultimate"));
            yield* play.expect(button("Give names")).toBeDisabled();
            yield* play.click(tick("Give Ex New to Ex Maxed"));
            assert.deepStrictEqual(done(), []);
            yield* play.click(button("Give 1 name"));
            yield* soon;
            assert.deepStrictEqual(
              asked.filter(({ path }) => path === "/accounts/give-name"),
              [
                {
                  path: "/accounts/give-name",
                  body: {
                    accountId: accountIdOf("Ex Maxed"),
                    username: "Ex Maxed",
                    wantedName: {
                      name: "Ex New",
                      holder: {
                        username: "Ex New",
                        updatedAt: "1969-01-01 12:00:00",
                      },
                    },
                    onlyIfFree: true,
                  },
                },
              ],
            );
            yield* play.expect(Locator.text("Gave 1 name")).toExist();
          }),
      ),
  );

  it.effect("asks the hiscores about a few at a time, and not about all", () =>
    withApp(
      { url: "/?show=names", answers: { "/names": json(claims(26)) } },
      ({ answers, asked, play }) =>
        Effect.gen(function* () {
          answers.set("/names/check", later(1, fits("match", "mismatch")));
          asked.length = 0;
          yield* play.click(start);
          assert.lengthOf(asked, 3);
          yield* play
            .expect(role("status"))
            .toHaveText("Checking the hiscores, 0 of 25");
          yield* play.expect(button("Give names")).toBeDisabled();
          yield* soon;
          assert.lengthOf(asked, 6);
          yield* play.expect(button("Give 3 names")).toBeDisabled();
          yield* TestClock.adjust("10 seconds");
          assert.lengthOf(asked, 25);
          yield* play.expect(button("Give 25 names")).toBeEnabled();
          yield* play
            .expect(role("status"))
            .toHaveText(
              "These are the first 25 of 26. Open this again for the rest.",
            );
        }),
    ),
  );

  it.effect("stops asking when the hiscores don't answer", () =>
    withApp(
      { url: "/?show=names", answers: { "/names": json(claims(9)) } },
      ({ answers, asked, play }) =>
        Effect.gen(function* () {
          answers.set(
            "/names/check",
            later(1, { ...fits("match", "match"), hiscores: "unavailable" }),
          );
          asked.length = 0;
          yield* play.click(start);
          yield* TestClock.adjust("20 seconds");
          assert.isAtMost(asked.length, 5);
          yield* play.expect(Locator.text("Couldn't check")).toHaveCount(9);
          yield* play.expect(button("Give names")).toBeDisabled();
        }),
    ),
  );
});
