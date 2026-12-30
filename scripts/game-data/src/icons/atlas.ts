import { Effect } from "effect";
import sharp from "sharp";

const CELL_WIDTH = 36;
const CELL_HEIGHT = 32;
const COLUMNS = 40;

/** Where every icon goes, and how large that makes the picture. */
export const layOut = (ids: ReadonlyArray<number>) => ({
  width: COLUMNS * CELL_WIDTH,
  height: Math.ceil(ids.length / COLUMNS) * CELL_HEIGHT,
  cellWidth: CELL_WIDTH,
  cellHeight: CELL_HEIGHT,
  icons: Object.fromEntries(
    ids.map((id, i) => [
      id,
      [(i % COLUMNS) * CELL_WIDTH, Math.floor(i / COLUMNS) * CELL_HEIGHT],
    ]),
  ),
});

/** One picture with all icons, so that a page needs a single request. */
export const drawAtlas = (
  icons: ReadonlyArray<readonly [number, Uint8Array]>,
) => {
  const { width, height, icons: places } = layOut(icons.map(([id]) => id));
  return Effect.tryPromise(() =>
    sharp({
      create: {
        width,
        height,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite(
        icons.map(([id, icon]) => {
          const [left = 0, top = 0] = places[id] ?? [];
          return { input: Buffer.from(icon), left, top };
        }),
      )
      .png({ compressionLevel: 9 })
      .toBuffer(),
  );
};
