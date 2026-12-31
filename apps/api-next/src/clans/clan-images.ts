import { Array, Effect, Predicate } from "effect";

import {
  CLAN_IMAGES,
  type ClanImageKind,
} from "@runeprofile/runescape/clan-page";

import type { Bucket } from "../platform/bucket.ts";

export const clanImageKey = (name: string) => `clan-images/${name}`;

/** Nothing points to these, so it does no harm when they stay. */
export const removeClanImages = (
  bucket: Bucket["Service"],
  names: ReadonlyArray<string | null | undefined>,
) => {
  const keys = names.filter(Predicate.isNotNullish).map(clanImageKey);
  return Array.isReadonlyArrayNonEmpty(keys)
    ? Effect.ignore(bucket.remove(keys), {
        log: "Error",
        message: "Removing clan images failed",
      })
    : Effect.void;
};

const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const readPngSize = (bytes: DataView) => {
  if (bytes.byteLength < 24) return null;
  if (PNG_START.some((byte, i) => bytes.getUint8(i) !== byte)) return null;
  return { width: bytes.getUint32(16), height: bytes.getUint32(20) };
};

const JPEG_START = 0xffd8;
/** Between C0 and CF, but without the size. */
const NO_FRAMES = new Set([0xc4, 0xc8, 0xcc]);

const readJpegSize = (bytes: DataView) => {
  if (bytes.byteLength < 4 || bytes.getUint16(0) !== JPEG_START) return null;
  let at = 2;
  while (at + 9 <= bytes.byteLength) {
    if (bytes.getUint8(at) !== 0xff) return null;
    const marker = bytes.getUint8(at + 1);
    if (marker >= 0xc0 && marker <= 0xcf && !NO_FRAMES.has(marker)) {
      return {
        width: bytes.getUint16(at + 7),
        height: bytes.getUint16(at + 5),
      };
    }
    at += 2 + bytes.getUint16(at + 2);
  }
  return null;
};

const readSize = { logo: readPngSize, banner: readJpegSize };

/**
 * The website makes every image the right type and size, so another one
 * didn't come from there.
 */
export const isValidClanImage = (kind: ClanImageKind, bytes: Uint8Array) => {
  const size = readSize[kind](
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
  );
  const { width, height } = CLAN_IMAGES[kind];
  return size?.width === width && size.height === height;
};
