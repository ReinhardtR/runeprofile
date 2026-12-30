import { deflate } from "pako";

const SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");

const crcTable = Int32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  return c;
});

const crc32 = (bytes: Uint8Array) => {
  let crc = -1;
  for (const byte of bytes)
    crc = (crc >>> 8) ^ (crcTable[(crc ^ byte) & 0xff] ?? 0);
  return ~crc >>> 0;
};

const chunk = (type: string, data: Uint8Array) => {
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, data.length + 8)), data.length + 8);
  return out;
};

export interface Image {
  readonly width: number;
  readonly height: number;
  /** One number per pixel: alpha, red, green, blue. */
  readonly pixels: Int32Array;
}

/**
 * A PNG with exactly the bytes Java's ImageIO writes. The icons we have were
 * made with it, so an icon that didn't change stays the same file.
 */
export const encodePng = ({ width, height, pixels }: Image): Uint8Array => {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);

  const rowLength = 1 + width * 4;
  const rows = Buffer.alloc(rowLength * height);
  pixels.forEach((argb, i) => {
    const at = Math.floor(i / width) * rowLength + 1 + (i % width) * 4;
    rows.writeUInt32BE(((argb << 8) | (argb >>> 24)) >>> 0, at);
  });

  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", deflate(rows, { level: 4 })),
    chunk("IEND", new Uint8Array()),
  ]);
};
