import { layer } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { LogView } from "./log-view.ts";

const ABYSSAL_SIRE = "Abyssal Sire";

const Message = UiSchema.TaggedEnum({ Picked: { pageName: Schema.String } });

const Log = Html.component({
  name: "Log",
  model: Schema.Struct({ pageName: Schema.String }),
  message: Message,
}).make({
  init: () => ({ pageName: ABYSSAL_SIRE }),
  update: (_, { pageName }) => ({ pageName }),
  view: (h, { pageName }) =>
    LogView(h, {
      props: { pageName, items: [] },
      onEmit: ({ pageName }) => Message.Picked({ pageName }),
      slots: { grid: h.p(`Items of ${pageName}`) },
    }),
});

const named = (name: string | RegExp) => HtmlLocator.role("button", { name });
const plate = Locator.and(Locator.tag("button"), Locator.attr("aria-expanded"));
const row = (name: RegExp) =>
  Locator.inside(HtmlLocator.label("Collection log page"), named(name));

layer(TestHost.layer(), { buildPerTest: true })("the log on a phone", (it) => {
  const open = Effect.gen(function* () {
    const play = yield* HtmlPlay.make(Log, {});
    yield* play.click(plate);
    yield* play.expect(plate).toHaveAttribute("aria-expanded", "true");
    return play;
  });

  it.effect("lists the pages of the section it is open on", () =>
    Effect.gen(function* () {
      const play = yield* open;
      yield* play.expect(row(/^Abyssal Sire/)).toBeFocused();
      yield* play.expect(Locator.tag("input")).toBeAbsent();
    }),
  );

  it.effect("shows another section without leaving the page", () =>
    Effect.gen(function* () {
      const play = yield* open;
      yield* play.click(named("Raids"));
      yield* play.expect(row(/^Theatre of Blood/)).toExist();
      yield* play.expect(plate).toHaveText(ABYSSAL_SIRE);
      yield* play.expect(plate).toHaveAttribute("aria-expanded", "true");
    }),
  );

  it.effect("shows the items of a page that is picked", () =>
    Effect.gen(function* () {
      const play = yield* open;
      yield* play.click(named("Raids"));
      yield* play.click(row(/^Theatre of Blood/));
      yield* play.expect(plate).toHaveText("Theatre of Blood");
      yield* play.expect(plate).toHaveAttribute("aria-expanded", "false");
      yield* play.expect(plate).toBeFocused();
      yield* play
        .expect(Locator.text("Items of Theatre of Blood"))
        .toHaveCount(1);
    }),
  );

  it.effect("goes back to the items from the page that was open", () =>
    Effect.gen(function* () {
      const play = yield* open;
      yield* play.click(row(/^Abyssal Sire/));
      yield* play.expect(plate).toHaveText(ABYSSAL_SIRE);
      yield* play.expect(plate).toHaveAttribute("aria-expanded", "false");
    }),
  );

  it.effect("closes again with the plate, and with Escape", () =>
    Effect.gen(function* () {
      const play = yield* open;
      yield* play.click(plate);
      yield* play.expect(plate).toHaveAttribute("aria-expanded", "false");
      yield* play.click(plate);
      yield* play.press("Escape");
      yield* play.expect(plate).toHaveAttribute("aria-expanded", "false");
      yield* play.expect(plate).toBeFocused();
    }),
  );
});

layer(TestHost.layer(), { buildPerTest: true })(
  "the log next to its pages",
  (it) => {
    it.effect("opens the first page of a section", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Log, {});
        yield* play.click(named("Raids"));
        yield* play.expect(plate).toHaveText("Chambers of Xeric");
        yield* play.expect(plate).toBeFocused(false);
      }),
    );
  },
);
