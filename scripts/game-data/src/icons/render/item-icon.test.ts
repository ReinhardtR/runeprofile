import { Result } from "effect";
import { Base64 } from "effect/encoding";
import { describe, expect, it } from "vitest";

import java from "../../testing/drawn-by-java.json" with { type: "json" };
import { plainItem } from "../../testing/game.ts";
import { encodePng } from "../png.ts";
import { createPalette, createTexture } from "./colors.ts";
import { drawItem } from "./item-icon.ts";
import { findItem, findStackVariant, linkItems } from "./items.ts";
import { readModel } from "./model.ts";

const bytesOf = (text: string) => Result.getOrThrow(Base64.decode(text));
const byNumber = <A, B>(all: Record<string, A>, to: (value: A) => B) =>
  new Map(Object.entries(all).map(([id, value]) => [Number(id), to(value)]));

const artwork = {
  items: linkItems(java.items.map((item) => ({ ...plainItem, ...item }))),
  models: byNumber<string, ReturnType<typeof readModel>>(java.models, (model) =>
    readModel(bytesOf(model)),
  ),
  textures: byNumber<
    (typeof java.textures)[keyof typeof java.textures],
    ReturnType<typeof createTexture>
  >(java.textures, (texture) =>
    createTexture({ ...texture, indexes: bytesOf(texture.indexes) }, 0.6),
  ),
  palette: createPalette(0.6),
};

describe("drawItem", () => {
  // Together they have notes, stacks, placeholders, textures and see-through faces.
  it.each(Object.entries(java.icons))(
    "draws item %s as RuneLite's Java does",
    (id, icon) => {
      const png = encodePng(drawItem(artwork, Number(id), 10_000));
      expect(Base64.encode(png)).toBe(icon);
    },
  );

  it("shows a stack only when there is one", () => {
    const tips = findItem(artwork.items, 45);
    expect(findStackVariant(artwork.items, tips, 1)).toBe(tips);
    expect(findStackVariant(artwork.items, tips, 10_000)).not.toBe(tips);
  });

  it("fails without the item's model", () => {
    expect(() => drawItem({ ...artwork, models: new Map() }, 45, 1)).toThrow(
      "No model",
    );
  });

  it("refuses a model it can't read", () => {
    expect(() => readModel(new Uint8Array(40))).toThrow("format");
  });
});
