/** The start of a PNG, with nothing in it. */
export const png = (width = 256, height = 256) => {
  const view = new DataView(new ArrayBuffer(40));
  view.setUint32(0, 0x89504e47);
  view.setUint32(4, 0x0d0a1a0a);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return { bytes: new Uint8Array(view.buffer) };
};

/** The same for a JPEG, with a segment before the one with the size. */
export const jpeg = (width = 1184, height = 720) => {
  const view = new DataView(new ArrayBuffer(40));
  view.setUint16(0, 0xffd8);
  view.setUint16(2, 0xffe0);
  view.setUint16(4, 6);
  view.setUint16(10, 0xffc0);
  view.setUint16(12, 17);
  view.setUint16(15, height);
  view.setUint16(17, width);
  return { bytes: new Uint8Array(view.buffer) };
};
