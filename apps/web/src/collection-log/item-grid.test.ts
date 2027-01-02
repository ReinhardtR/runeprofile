// @vitest-environment happy-dom
import { assert, describe, it } from "@effect/vitest";
import { Effect, Schedule, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { BrowserHost, Html, HtmlServer } from "effect/ui/html";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";
import { vi } from "vitest";

import { TAP } from "../testing/tap.ts";
import { ItemGrid } from "./item-grid.ts";
import { findPage, ownedItems } from "./owned-items.ts";

const ORPHAN = 13262;
const createdAt = "2026-12-30 12:00:00";

const Grid = Html.component({
  name: "Grid",
  props: Schema.Struct({ quantity: Schema.Finite }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { quantity } = h.props;
    const page = findPage("All Pets")?.page;
    return h.div.children(
      page &&
        ItemGrid(h, {
          page,
          owned: ownedItems([
            { id: ORPHAN, name: "Abyssal orphan", quantity, createdAt },
          ]),
          atlas: AsyncResult.initial(true),
        }),
    );
  },
});

const names = [
  { quantity: 0, name: "Abyssal orphan, missing" },
  { quantity: 1, name: "Abyssal orphan" },
  { quantity: 3, name: "Abyssal orphan, 3" },
];

describe("the items of a log", () => {
  it.effect.each(names)(
    "say what they are without their picture: $name",
    ({ quantity, name }) =>
      Effect.gen(function* () {
        const { html } = yield* HtmlServer.renderToHtml(Grid, { quantity });
        assert.include(html, `aria-label="${name}"`);
      }),
  );
});

const eventually = <A>(read: () => A | null | undefined) =>
  Effect.suspend(() => Effect.fromNullishOr(read())).pipe(
    Effect.retry(Schedule.spaced("10 millis")),
    Effect.timeout("3 seconds"),
  );

const pointAtOrphan = Effect.gen(function* () {
  const container = document.createElement("div");
  document.body.replaceChildren(container);
  yield* BrowserHost.mountEffect(Grid, { quantity: 1 }, container);
  const item = yield* eventually(() =>
    document.querySelector("[aria-label='Abyssal orphan']"),
  );
  for (const type of ["pointerover", "pointerenter", "pointermove"]) {
    item.dispatchEvent(
      new PointerEvent(type, { bubbles: true, pointerType: "mouse" }),
    );
  }
  return (text: string) =>
    eventually(
      () =>
        document
          .querySelector("[data-side][data-open]")
          ?.textContent.includes(text) || null,
    );
});

describe("the tooltip of an item", () => {
  it.live("says so when it can't get the drop rates, and tries again", () =>
    Effect.gen(function* () {
      vi.doMock("./drop-rates.ts", () => Promise.reject(new Error("gone")));
      const before = yield* pointAtOrphan;
      yield* before("Couldn't load the drop rates.");
      vi.doUnmock("./drop-rates.ts");
      const after = yield* pointAtOrphan;
      yield* after("1/25.6");
    }),
  );
});

it.effect("a finger gets the tooltip, with a link to the wiki", () =>
  Effect.gen(function* () {
    const play = yield* HtmlPlay.make(Grid, { quantity: 1 });
    const wiki = HtmlLocator.role("link", { name: "Open on the wiki" });
    yield* play.expect(wiki).toBeAbsent();
    yield* play.fire(
      HtmlLocator.role("link", { name: "Abyssal orphan" }),
      "click",
      TAP,
    );
    yield* play
      .expect(wiki)
      .toHaveAttribute(
        "href",
        "https://oldschool.runescape.wiki/w/Abyssal_orphan",
      );
  }).pipe(Effect.provide(TestHost.layer())),
);
