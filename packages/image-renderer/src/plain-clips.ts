type Box = readonly [x: number, y: number, width: number, height: number];

const BOX = 'x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"';
const PLAIN = new RegExp(
  `<(mask|clipPath) id="([^"]+)"><rect ${BOX}(?: fill="#fff")?/></\\1>`,
  "g",
);
const IMAGE = new RegExp(`<image ${BOX}[^>]*>`, "g");
const CLIP = / (?:clip-path|mask)="url\(#([^)]+)\)"/g;

const boxOf = (numbers: readonly string[]) =>
  numbers.map(Number) as unknown as Box;

const holds = ([x, y, width, height]: Box, [left, top, w, h]: Box) =>
  x <= left && y <= top && x + width >= left + w && y + height >= top + h;

/**
 * Takes away what cuts nothing off an image. satori clips each one to its own
 * box, twice, and resvg paints the whole picture on the side for every clip.
 */
export function dropPlainClips(svg: string): string {
  const boxes = new Map(
    [...svg.matchAll(PLAIN)].map(([, , id, ...numbers]) => [
      id,
      boxOf(numbers),
    ]),
  );
  return svg.replace(IMAGE, (image: string, ...numbers: string[]) =>
    image.replace(CLIP, (clip, id: string) => {
      const box = boxes.get(id);
      return box && holds(box, boxOf(numbers.slice(0, 4))) ? "" : clip;
    }),
  );
}
