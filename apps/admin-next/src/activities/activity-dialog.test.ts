import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";

import { type Play, json, withApp } from "../testing/with-app.ts";

const { role } = HtmlLocator;
const button = (name: string | RegExp) => role("button", { name });
const field = (name: string) => role("combobox", { name });
const option = (name: string | RegExp) => role("option", { name });
const soon = TestClock.adjust("1 second");

const pickKind = Effect.fnUntraced(function* (play: Play, kind: string) {
  yield* play.click(field("Kind"));
  yield* play.click(option(kind));
  yield* Effect.promise(() => import("./drop-field.ts"));
  yield* soon;
});

const pick = Effect.fnUntraced(function* (
  play: Play,
  name: string,
  typed: string,
) {
  yield* play.focus(field(name));
  yield* play.type(field(name), typed);
  yield* play.press("Enter");
});

const savedWith =
  (steps: (play: Play) => Effect.Effect<void, unknown>) => (kind: string) =>
    withApp({ url: "/player/Example" }, ({ asked, play }) =>
      Effect.gen(function* () {
        yield* play.click(button("Add one"));
        yield* soon;
        yield* pickKind(play, kind);
        yield* steps(play);
        yield* play.click(button("Save"));
        yield* soon;
        const body = asked.find(({ path }) => path === "/activities/create");
        return Reflect.get(Object(body?.body), "activity");
      }),
    );

describe("the dialog of an activity", () => {
  it.effect("finds what dropped by its name, also outside the log", () =>
    Effect.gen(function* () {
      const saved = savedWith((play) =>
        Effect.gen(function* () {
          yield* pick(play, "Item", "steel cannonball");
          yield* play.type(HtmlLocator.label("Value in gp"), "1000");
        }),
      );
      assert.deepStrictEqual(yield* saved("Drop"), {
        type: "valuable_drop",
        data: { itemId: 2, value: 1000 },
      });
    }),
  );

  const named = [
    ["Collection log", { Item: "twisted bow" }, { itemId: 20997 }],
    ["Collection log", { Item: "20997" }, { itemId: 20997 }],
    ["Quest", { Quest: "black knights" }, { questId: 10 }],
    ["Combat task", { "Combat task": "noxious foe" }, { taskIndex: 0 }],
    ["Combat tier", { Tier: "grandm" }, { tierId: 6 }],
    ["Diary", { Area: "ardougne", Tier: "elite" }, { areaId: 1, tier: 3 }],
  ] as const;
  for (const [kind, typed, data] of named) {
    const [first] = Object.values(typed);
    it.effect(`finds ${first} for ${kind}`, () =>
      Effect.gen(function* () {
        const saved = savedWith((play) =>
          Effect.forEach(
            Object.entries(typed),
            ([name, text]) => pick(play, name, text),
            { discard: true },
          ),
        );
        assert.deepStrictEqual(
          Reflect.get(Object(yield* saved(kind)), "data"),
          data,
        );
      }),
    );
  }

  it.effect(
    "keeps an item that we don't know when something else changes",
    () =>
      withApp(
        {
          url: "/player/Example",
          answers: {
            "/activities/list": json({
              activities: [
                {
                  id: "a1",
                  type: "valuable_drop",
                  data: { itemId: 999999, value: 5 },
                  createdAt: "1969-12-31 11:00:00",
                },
              ],
              counts: [{ type: "valuable_drop", count: 1 }],
            }),
          },
        },
        ({ asked, play }) =>
          Effect.gen(function* () {
            yield* play.click(button(/^Edit Got a drop/));
            yield* Effect.promise(() => import("./drop-field.ts"));
            yield* soon;
            yield* play.expect(field("Item")).toHaveValue("Number 999999");
            yield* play.type(HtmlLocator.label("Value in gp"), "6");
            yield* play.click(button("Save"));
            yield* soon;
            const { body } =
              asked.find(({ path }) => path === "/activities/update") ?? {};
            assert.deepStrictEqual(Reflect.get(Object(body), "activity"), {
              type: "valuable_drop",
              data: { itemId: 999999, value: 6 },
            });
          }),
      ),
  );
});
