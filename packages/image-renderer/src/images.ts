import type { ImageElement } from "./parse-html";

const TIMEOUT_MS = 5000;

/** Drawn in place of an image that fails to load. */
const TRANSPARENT_PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVQI12NgAAIAAAUAAeImBZsAAAAASUVORK5CYII=";

/** Just enough of a PNG to be recognised as one, numbered to be unique. */
function standInBytes(index: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  bytes.set([0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1], 12);
  new DataView(bytes.buffer).setUint32(29, index);
  return bytes;
}

const toDataUri = (bytes: Uint8Array, type: string) => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:${type};base64,${btoa(binary)}`;
};

async function load(src: string): Promise<string> {
  if (src.startsWith("data:")) return src;
  try {
    const response = await fetch(src, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return toDataUri(
      new Uint8Array(await response.arrayBuffer()),
      response.headers.get("content-type") ?? "image/png",
    );
  } catch (error) {
    console.error({ event: "image_load_failed", src, error: String(error) });
    return TRANSPARENT_PIXEL;
  }
}

/**
 * Swaps every `<img>` for a tiny stand-in while satori lays the image out,
 * and returns a function that puts the real ones into the SVG.
 *
 * satori only needs an image's size, which our HTML always states. Given
 * the image itself it decodes it, keeps it in memory for the life of the
 * isolate (every player's portrait included), remembers a failed download
 * forever, and shares a running download between requests, which a Worker
 * does not allow.
 */
export async function takeOutImages(
  root: ImageElement,
): Promise<(svg: string) => string> {
  const images: Promise<{ standIn: string; uri: string }>[] = [];

  const visit = ({ props }: ImageElement) => {
    if (typeof props.src === "string") {
      const bytes = standInBytes(images.length);
      const standIn = toDataUri(bytes, "image/png");
      images.push(load(props.src).then((uri) => ({ standIn, uri })));
      props.src = bytes.buffer;
    }
    for (const child of props.children) {
      if (typeof child !== "string") visit(child);
    }
  };
  visit(root);

  const loaded = await Promise.all(images);
  return (svg) =>
    loaded.reduce(
      (result, { standIn, uri }) => result.replace(standIn, () => uri),
      svg,
    );
}
