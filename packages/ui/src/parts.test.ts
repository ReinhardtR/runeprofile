import { layer } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { afterEach, expect, vi } from "vitest";

import { Gallery } from "./testing/gallery.ts";

const { role } = HtmlLocator;
const button = (name: string) => role("button", { name });

afterEach(() => vi.unstubAllGlobals());

layer(TestHost.layer(), { buildPerTest: true })("the parts", (it) => {
  it.effect("say what is wrong with a field until it's right", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Gallery, {});
      const problem = Locator.text("A name is needed.");
      yield* play.expect(problem).toExist();
      yield* play.type(HtmlLocator.label("Name"), "Example");
      yield* play.expect(problem).toBeAbsent();
    }),
  );

  it.effect("pick from a select and from a menu", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Gallery, {});
      yield* play.click(role("combobox", { name: "Pick one" }));
      yield* play.click(role("option", { name: "Plum" }));
      yield* play.expect(role("option", { name: "Plum" })).toBeAbsent();
      yield* play
        .expect(role("combobox", { name: "Pick one" }))
        .toHaveText("Plum");

      yield* play.click(button("Fruit"));
      yield* play.click(role("menuitem", { name: "Apple" }));
      yield* play
        .expect(role("combobox", { name: "Pick one" }))
        .toHaveText("Apple");
    }),
  );

  it.effect("keep a question open while its answer is on its way", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Gallery, {});
      const question = role("dialog", { name: "Delete the fruit?" });
      yield* play.click(button("Delete"));
      yield* play.click(button("Cancel"));
      yield* play.expect(question).toBeAbsent();

      yield* play.click(button("Delete"));
      yield* play.click(button("Delete it"));
      yield* play.click(button("Close"));
      yield* play.expect(question).toExist();
    }),
  );

  it.effect("lead to the last page, and not to one before the first", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Gallery, {});
      const link = (label: string) => play.expect(HtmlLocator.label(label));
      yield* link("Last page").toHaveAttributes({ href: "?page=3" });
      yield* link("Next page").toHaveAttributes({ href: "?page=2" });
      yield* link("First page").toHaveAttributes({ "aria-disabled": "true" });
    }),
  );

  it.effect("say which one of a few is picked", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Gallery, {});
      yield* play.click(button("Plum"));
      yield* play
        .expect(button("Plum"))
        .toHaveAttributes({ "aria-pressed": "true" });
      yield* play
        .expect(button("Pear"))
        .toHaveAttributes({ "aria-pressed": "false" });
    }),
  );

  it.effect("say whether something was copied", () =>
    Effect.gen(function* () {
      const copied = new Array<string>();
      vi.stubGlobal("navigator", {
        clipboard: {
          writeText: async (text: string) => {
            if (copied.length > 0) throw new Error("not allowed");
            copied.push(text);
          },
        },
      });
      const play = yield* HtmlPlay.make(Gallery, {});
      const copy = button("Copy the fruit");
      yield* play.click(copy);
      yield* play.expect(Locator.text("Copied the fruit")).toExist();
      expect(copied).toEqual(["pear"]);
      yield* play.click(copy);
      yield* play.expect(Locator.text("Could not copy")).toExist();
    }),
  );
});
