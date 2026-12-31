import { it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { withApp } from "../testing/with-app.ts";

const { role } = HtmlLocator;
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
