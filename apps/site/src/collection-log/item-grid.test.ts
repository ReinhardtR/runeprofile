import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html, HtmlServer } from "effect/ui/html";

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

describe("the items of a log", () => {
  it.effect.each([
    [0, "Abyssal orphan, missing"],
    [1, "Abyssal orphan"],
    [3, "Abyssal orphan, 3"],
  ])("say what they are without their picture: %d", ([quantity, name]) =>
    Effect.gen(function* () {
      const { html } = yield* HtmlServer.renderToHtml(Grid, { quantity });
      assert.include(html, `aria-label="${name}"`);
    }),
  );
});
