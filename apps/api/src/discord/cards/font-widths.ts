/** Only what we need of a TrueType font. */
export interface FontWidths {
  /** By code point, for text of size 1. */
  readonly widths: ReadonlyMap<number, number>;
  /** Of what is drawn for a character that the font doesn't have. */
  readonly missing: number;
}

const WINDOWS_UNICODE = 3;

/**
 * Reads how wide each character is. The four tables it needs, and a `cmap` in
 * format 4, are in both of our fonts.
 */
export const readFontWidths = (font: Uint8Array): FontWidths => {
  const view = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const u16 = (at: number) => view.getUint16(at);
  const u32 = (at: number) => view.getUint32(at);

  const tableAt = (name: string) => {
    for (let at = 12; at < 12 + u16(4) * 16; at += 16) {
      const tag = String.fromCharCode(...font.subarray(at, at + 4));
      if (tag === name) return u32(at + 8);
    }
    throw new Error(`The font has no table ${name}`);
  };

  const unitsPerEm = u16(tableAt("head") + 18);
  const measured = u16(tableAt("hhea") + 34);
  const widthsAt = tableAt("hmtx");
  // The last ones all have the same width, so only the first of them has one.
  const widthOf = (glyph: number) =>
    u16(widthsAt + Math.min(glyph, measured - 1) * 4) / unitsPerEm;

  const cmap = tableAt("cmap");
  let charactersAt = 0;
  for (let at = cmap + 4; at < cmap + 4 + u16(cmap + 2) * 8; at += 8) {
    if (u16(at) === WINDOWS_UNICODE) charactersAt = cmap + u32(at + 4);
  }

  // Ranges of characters, in four lists after each other.
  const listSize = u16(charactersAt + 6);
  const endsAt = charactersAt + 14;
  const startsAt = endsAt + listSize + 2;
  const deltasAt = startsAt + listSize;
  const offsetsAt = deltasAt + listSize;
  const widths = new Map<number, number>();
  for (let i = 0; i < listSize; i += 2) {
    const start = u16(startsAt + i);
    const offset = u16(offsetsAt + i);
    for (let code = start; code <= u16(endsAt + i) && code < 0xffff; code++) {
      const listed =
        offset === 0 ? code : u16(offsetsAt + i + offset + (code - start) * 2);
      if (offset !== 0 && listed === 0) continue;
      const glyph = (listed + u16(deltasAt + i)) & 0xffff;
      if (glyph !== 0) widths.set(code, widthOf(glyph));
    }
  }
  return { widths, missing: widthOf(0) };
};
