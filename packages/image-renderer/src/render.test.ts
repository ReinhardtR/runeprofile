import { Resvg } from "@resvg/resvg-wasm";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";

import { createRenderer } from "./render";

const { resolve } = createRequire(import.meta.url);
const compile = async (path: string) =>
  WebAssembly.compile(await readFile(resolve(path)));

let render: (html: string) => Promise<Uint8Array>;
beforeAll(async () => {
  const renderPng = createRenderer({
    resvg: await compile("@resvg/resvg-wasm/index_bg.wasm"),
    yoga: await compile("yoga-wasm-web/dist/yoga.wasm"),
  });
  const data = await readFile(
    new URL(
      "../../../apps/web/src/core/assets/fonts/runescape.ttf",
      import.meta.url,
    ),
  );
  render = (html) =>
    renderPng(html, {
      width: 40,
      height: 20,
      fonts: [{ name: "RuneScape", data }],
    });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The colour of one pixel of a PNG, read back by drawing it 1:1. */
function pixel(png: Uint8Array, x: number, y: number) {
  const href = `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
  const { pixels, width } = new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><image href="${href}" width="40" height="20"/></svg>`,
  ).render();
  return [...pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
}

const box = (css: string, children = "") =>
  `<div style="display: flex; width: 40px; height: 20px; ${css}">${children}</div>`;

describe("createRenderer", () => {
  // Runs first, so these also race to set up the wasm.
  test("draws overlapping images independently", async () => {
    const colours = ["#ff0000", "#00ff00", "#0000ff"];
    const images = await Promise.all(
      colours.map((colour) =>
        render(box(`background-color: ${colour};`, "<span>hi</span>")),
      ),
    );
    expect(images.map((png) => pixel(png, 38, 18))).toEqual([
      [255, 0, 0, 255],
      [0, 255, 0, 255],
      [0, 0, 255, 255],
    ]);
  });

  test("draws gradients, over whatever is behind them", async () => {
    const linear = await render(
      box(
        "background-image: linear-gradient(to right, rgba(255,0,0,1), rgba(255,0,0,0));",
      ),
    );
    expect(pixel(linear, 0, 10)[3]).toBeGreaterThan(245);
    expect(pixel(linear, 39, 10)[3]).toBeLessThan(10);

    const radial = await render(
      box(
        "background-image: radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 0%, rgba(0,0,0,0.5) 100%);",
      ),
    );
    expect(pixel(radial, 20, 10)[3]).toBeLessThan(10);
    expect(pixel(radial, 0, 0)[3]).toBeGreaterThan(115);
    expect(pixel(radial, 0, 0)[3]).toBeLessThan(130);
  });

  test("an image that fails to load leaves a gap, and is tried again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const red = await render(box("background-color: #ff0000;"));
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(new Response(red as BodyInit));
    vi.stubGlobal("fetch", fetch);

    const html = box(
      "",
      `<img src="https://icons.example/1.png" width="40" height="20" />`,
    );
    expect(pixel(await render(html), 20, 10)).toEqual([0, 0, 0, 0]);
    expect(pixel(await render(html), 20, 10)).toEqual([255, 0, 0, 255]);
  });
});
