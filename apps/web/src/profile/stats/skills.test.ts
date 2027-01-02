import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { settings } from "../../settings/flags.ts";
import { TAP } from "../../testing/tap.ts";
import { Skills } from "./skills.ts";

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });
const openSkills = HtmlPlay.make(Skills, {
  skills: [{ name: "Attack", xp: 200_000_000 }],
});

const browser = settings.pipe(
  Layer.provideMerge(KeyValueStore.layerMemory),
  Layer.provideMerge(TestHost.layer()),
);

layer(browser, { buildPerTest: true })("a skill", (it) => {
  it.effect("tells a finger about itself, with the switch in there", () =>
    Effect.gen(function* () {
      const play = yield* openSkills;
      yield* play.fire(button(/^Attack ?99/), "click", TAP);
      yield* play.expect(Locator.text("200,000,000")).toExist();
      yield* play.click(button("Show virtual levels"));
      yield* play.expect(button(/^Attack ?126/)).toExist();
      yield* play.click(button("Show real levels"));
      yield* play.expect(button(/^Attack ?99/)).toExist();
    }),
  );

  it.effect("switches for a mouse", () =>
    Effect.gen(function* () {
      const play = yield* openSkills;
      yield* play.click(button(/^Attack ?99/));
      yield* play.expect(button(/^Attack ?126/)).toExist();
      yield* play.expect(button("Show real levels")).toBeAbsent();
    }),
  );
});
