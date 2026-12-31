import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { loadModel } from "./load-model";

const asked: string[] = [];

beforeAll(() => {
  vi.stubGlobal("ProgressEvent", class {});
  vi.stubGlobal("self", globalThis);
  vi.stubGlobal("createImageBitmap", async () => ({ close() {} }));
  vi.spyOn(console, "error").mockReturnValue();
  vi.stubGlobal("fetch", async (address: Request | string) => {
    const url = typeof address === "string" ? address : address.url;
    if (!url.startsWith("data:")) asked.push(url);
    return new Response(new Uint8Array(36));
  });
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const OWN_DATA = `data:application/octet-stream;base64,${btoa("\0".repeat(36))}`;

const triangleFrom = (uri: string, picture?: string): ArrayBuffer => {
  const json = JSON.stringify({
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [
      picture
        ? { pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }
        : {},
    ],
    ...(picture && { textures: [{ source: 0 }], images: [{ uri: picture }] }),
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3" }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    buffers: [{ byteLength: 36, uri }],
  });
  const text = new TextEncoder().encode(
    json.padEnd(Math.ceil(json.length / 4) * 4),
  );
  const file = new Uint8Array(20 + text.length);
  const view = new DataView(file.buffer);
  [0x46546c67, 2, file.length, text.length, 0x4e4f534a].forEach((value, i) =>
    view.setUint32(i * 4, value, true),
  );
  file.set(text, 20);
  return file.buffer;
};

it.each(["https://example.com/who-is-looking", "//example.com/a", "/a"])(
  "never asks for a part of a model at %s",
  async (address) => {
    await expect(loadModel(triangleFrom(address))).rejects.toThrow(
      "can't load anything from another address",
    );
    expect(asked).toEqual([]);
  },
);

it("shows a model without a picture that is at another address", async () => {
  await loadModel(triangleFrom(OWN_DATA, "https://example.com/who.png"));
  expect(asked).toEqual([]);
});

it("loads what is in the file itself", async () => {
  const { format } = await loadModel(triangleFrom(OWN_DATA));
  expect(format).toBe("glb");
});
