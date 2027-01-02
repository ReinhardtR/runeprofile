import { assert, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { account } from "../testing/example-answers.ts";
import { json, later, withApp } from "../testing/with-app.ts";

const { label, role } = HtmlLocator;
const button = (name: string | RegExp) => role("button", { name });
const soon = Effect.repeat(TestClock.adjust("1 second"), { times: 2 });
const beside = role("region", { name: "Preview" });

it.effect("shows a card beside the list, and what to do until then", () =>
  withApp({ url: "/discord-preview?tab=presets" }, ({ play }) =>
    Effect.gen(function* () {
      const nothing = Locator.inside(
        beside,
        Locator.text("Nothing to look at yet"),
      );
      const name = "Quest, Desert Treasure II";
      yield* play.expect(nothing).toExist();
      yield* play.click(role("button", { name: `Preview ${name}` }));
      yield* TestClock.adjust("1 second");
      yield* play.expect(nothing).toBeAbsent();
      yield* play
        .expect(Locator.inside(beside, role("heading", { name })))
        .toExist();
      yield* play.click(role("button", { name: "Close the preview" }));
      yield* play.expect(nothing).toExist();
    }),
  ),
);

it.effect("only posts when asked to, and shows it on Enter", () =>
  withApp({ url: "/discord-preview?tab=manual" }, ({ asked, play }) =>
    Effect.gen(function* () {
      const askedFor = (path: string) =>
        asked.filter((one) => one.path === path).length;
      yield* play.click(role("combobox", { name: "Skill" }));
      yield* play.click(role("option", { name: "Fishing" }));
      yield* play.type(label("Level"), "99");
      yield* play.submit(role("form"));
      yield* soon;
      assert.strictEqual(askedFor("/simulator/preview"), 1);
      assert.strictEqual(askedFor("/simulator/send"), 0);
      yield* play.click(button("Send to Discord"));
      yield* soon;
      assert.strictEqual(askedFor("/simulator/send"), 1);
    }),
  ),
);

it.effect("has nobody below the field who doesn't fit what is typed", () =>
  withApp(
    {
      url: "/discord-preview",
      answers: {
        "/accounts/search": json([account("Ex 1"), account("Ex 2")]),
      },
    },
    ({ answers, play }) =>
      Effect.gen(function* () {
        const field = label("Find a player");
        const activities = role("checkbox", { name: /^Select Reached/ });
        yield* play.type(field, "ex");
        yield* soon;
        yield* play.click(button(/Ex 1$/));
        yield* soon;
        yield* play.expect(activities).toHaveCount(3);

        answers.set("/accounts/search", later(5, [account("Ex 2")]));
        yield* play.type(field, "ex 2");
        yield* play.expect(button(/Ex 1$/)).toBeAbsent();
        yield* play.expect(activities).toBeAbsent();
        yield* play.click(button(/Ex 2$/));
        yield* soon;
        yield* play.expect(activities).toHaveCount(3);
      }),
  ),
);

it.effect("says when more players have that name", () =>
  withApp(
    {
      url: "/discord-preview",
      answers: {
        "/accounts/search": json(
          Array.makeBy(26, (i) => account(`Ex ${i + 101}`)),
        ),
      },
    },
    ({ play }) =>
      Effect.gen(function* () {
        yield* play.type(label("Find a player"), "ex");
        yield* soon;
        yield* play.expect(button(/Ex 1\d\d$/)).toHaveCount(25);
        yield* play
          .expect(Locator.text("There are more. Type more of the name."))
          .toExist();
      }),
  ),
);
