import { Result } from "effect";
import { Base64 } from "effect/encoding";

import assets from "./card-assets.json";
import { type FontWidths, readFontWidths } from "./font-widths.ts";

const regular = Result.getOrThrow(Base64.decode(assets.fontRegular));
const bold = Result.getOrThrow(Base64.decode(assets.fontBold));

const font = (data: Uint8Array, weight: 400 | 700) => ({
  name: "RuneScape",
  data: new Uint8Array(data).buffer,
  weight,
  style: "normal" as const,
});
export const FONTS = [font(regular, 400), font(bold, 700)];

const WIDTHS: { readonly [weight in "regular" | "bold"]: FontWidths } = {
  regular: readFontWidths(regular),
  bold: readFontWidths(bold),
};

/** How wide a text will be drawn, in the unit of the size. */
export const measure = (
  text: string,
  weight: keyof typeof WIDTHS,
  size: number,
) => {
  const { widths, missing } = WIDTHS[weight];
  let total = 0;
  for (const character of text) {
    total += widths.get(character.codePointAt(0) ?? 0) ?? missing;
  }
  return total * size;
};
