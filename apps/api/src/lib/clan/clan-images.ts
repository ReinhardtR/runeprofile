import { z } from "zod";

import { CLAN_IMAGES, ClanImageKind } from "@runeprofile/runescape";

import { RuneProfileInvalidImageError } from "~/lib/errors";

/** Ours come out at 20 to 300 KB, so this is only a guard against abuse. */
const MAX_IMAGE_BYTES = 1024 * 1024;
/** Both pictures, and some room for the links and the form around them. */
export const MAX_CLAN_PAGE_BYTES = 2 * MAX_IMAGE_BYTES + 16 * 1024;

const EXTENSIONS = { logo: "png", banner: "jpg" } as const;
const CONTENT_TYPES = { png: "image/png", jpg: "image/jpeg" } as const;

/** A picture, or null for the empty field that takes it off. */
export const clanImageSchema = z.union([
  z.literal("").transform(() => null),
  z.instanceof(File).refine((file) => file.size <= MAX_IMAGE_BYTES),
]);

const FILE_NAME = /^[0-9a-f-]{36}\.(png|jpg)$/;
export const clanImageNameSchema = z.string().regex(FILE_NAME);

/** Usernames, the other keys in this bucket, can't contain a slash. */
export const createClanImageKey = (fileName: string) =>
  `clan-images/${fileName}`;

export const getClanImageType = (fileName: string) =>
  CONTENT_TYPES[fileName.endsWith(".png") ? "png" : "jpg"];

const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function getPngSize(bytes: DataView) {
  if (bytes.byteLength < 24) return null;
  if (PNG_START.some((byte, i) => bytes.getUint8(i) !== byte)) return null;
  return { width: bytes.getUint32(16), height: bytes.getUint32(20) };
}

function getJpegSize(bytes: DataView) {
  if (bytes.byteLength < 4 || bytes.getUint16(0) !== 0xffd8) return null;
  let at = 2;
  while (at + 9 <= bytes.byteLength) {
    if (bytes.getUint8(at) !== 0xff) return null;
    const marker = bytes.getUint8(at + 1);
    // The frame header, which has the size. C4, C8 and CC are something else.
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      return {
        width: bytes.getUint16(at + 7),
        height: bytes.getUint16(at + 5),
      };
    }
    at += 2 + bytes.getUint16(at + 2);
  }
  return null;
}

/**
 * Stores a picture and returns its file name. The website already made it the
 * right size and type, so anything else didn't come from there.
 */
export async function uploadClanImage(
  bucket: R2Bucket,
  kind: ClanImageKind,
  file: File,
) {
  const body = await file.arrayBuffer();
  const view = new DataView(body);
  const size = kind === "logo" ? getPngSize(view) : getJpegSize(view);
  const { width, height } = CLAN_IMAGES[kind];
  if (size?.width !== width || size.height !== height) {
    throw RuneProfileInvalidImageError;
  }
  const fileName = `${crypto.randomUUID()}.${EXTENSIONS[kind]}`;
  await bucket.put(createClanImageKey(fileName), body, {
    httpMetadata: { contentType: getClanImageType(fileName) },
  });
  return fileName;
}

/** Never throws: a file nothing points to anymore does no harm. */
export async function deleteClanImages(
  bucket: R2Bucket,
  fileNames: (string | null | undefined)[],
) {
  const keys = fileNames.flatMap((name) =>
    name ? [createClanImageKey(name)] : [],
  );
  if (keys.length === 0) return;
  try {
    await bucket.delete(keys);
  } catch (error) {
    console.error("Failed to delete clan images:", error);
  }
}
