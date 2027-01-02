import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { AppRoute } from "./routes.ts";
import { type Play, later, withApp } from "./testing/with-app.ts";

const { label, role } = HtmlLocator;
const button = (name: string | RegExp) => role("button", { name });
const soon = TestClock.adjust("1 second");

const awayAndBack = Effect.fnUntraced(function* (play: Play) {
  const router = yield* Router.Router;
  yield* router.push(AppRoute.Players());
  yield* soon;
  yield* play.expect(Locator.text(/^Banned automatically/)).toExist();
  yield* router.back;
  yield* soon;
});

describe("coming back to a page", () => {
  it.effect("starts a new API key over", () =>
    withApp({ url: "/api-keys" }, ({ play }) =>
      Effect.gen(function* () {
        const key = Locator.text("rp_example");
        yield* play.click(button("New key"));
        yield* play.type(label("Name, like the app that uses it"), "Example");
        yield* play.click(button("Create"));
        yield* soon;
        yield* play.expect(key).toExist();
        yield* awayAndBack(play);
        yield* play.expect(key).toBeAbsent();
      }),
    ),
  );

  it.effect("has no button that waits forever", () =>
    withApp(
      { url: "/api-keys", answers: { "/api-keys/set-active": later(5, null) } },
      ({ play }) =>
        Effect.gen(function* () {
          const turnOff = button("Turn off Example app");
          yield* play.click(turnOff);
          yield* play.expect(turnOff).toBeDisabled();
          yield* awayAndBack(play);
          yield* play.expect(turnOff).toBeEnabled();
        }),
    ),
  );

  it.effect("has no dialog that waits forever", () =>
    withApp(
      {
        url: "/player/Example",
        answers: { "/accounts/update": later(5, null) },
      },
      ({ asked, play }) =>
        Effect.gen(function* () {
          const save = Effect.gen(function* () {
            yield* play.type(label("Clan title"), "Example");
            yield* play.click(button("Save"));
          });
          const saved = () =>
            asked.filter(({ path }) => path === "/accounts/update").length;
          yield* play.click(button("Edit"));
          yield* save;
          assert.strictEqual(saved(), 1);
          yield* awayAndBack(play);
          yield* save;
          assert.strictEqual(saved(), 2);
        }),
    ),
  );

  it.effect("has what was typed for Discord, and sends again", () =>
    withApp(
      {
        url: "/discord-preview?tab=presets",
        answers: { "/simulator/send": later(5, { sent: 1 }) },
      },
      ({ play }) =>
        Effect.gen(function* () {
          const channel = label("Discord channel ID");
          const sendAll = button(/^Send all/);
          yield* play.type(channel, "2");
          yield* play.click(sendAll);
          yield* play.expect(sendAll).toBeDisabled();
          yield* awayAndBack(play);
          yield* play.expect(channel).toHaveValue("2");
          yield* play.expect(sendAll).toBeEnabled();
        }),
    ),
  );
});
