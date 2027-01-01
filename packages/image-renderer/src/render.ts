import { Resvg, initWasm } from "@resvg/resvg-wasm";
import satori, { type SatoriOptions, init as initSatori } from "satori/wasm";
import initYoga from "yoga-wasm-web";

import { takeOutImages } from "./images";
import { inlineGradients } from "./inline-gradients";
import { parseHtml } from "./parse-html";
import { dropPlainClips } from "./plain-clips";

export type RenderOptions = {
  width: number;
  height: number;
  fonts: SatoriOptions["fonts"];
};

type WasmModules = { resvg: WebAssembly.Module; yoga: WebAssembly.Module };

/** Takes the wasm modules as arguments so tests can load them from disk. */
export function createRenderer(wasm: WasmModules) {
  let resvgReady = false;
  let yogaReady = false;

  // Once per isolate. Swapping yoga while another image is being laid out
  // breaks that image, and so would two first renders at the same time:
  // hence the second look after each await. Sharing one promise instead
  // would make a request wait on another request's work.
  async function init() {
    if (!yogaReady) {
      const yoga = await initYoga(wasm.yoga);
      if (!yogaReady) {
        initSatori(yoga);
        yogaReady = true;
      }
    }
    if (!resvgReady) {
      try {
        await initWasm(wasm.resvg);
      } catch (error) {
        // initWasm rejects when another render got here first.
        if (!String(error).includes("Already initialized")) throw error;
      }
      resvgReady = true;
    }
  }

  return async function renderPng(
    html: string,
    { width, height, fonts }: RenderOptions,
  ): Promise<Uint8Array<ArrayBuffer>> {
    const element = parseHtml(html);
    const [putBackImages] = await Promise.all([takeOutImages(element), init()]);
    const svg = await satori(element as Parameters<typeof satori>[0], {
      width,
      height,
      fonts,
    });

    // Both live in wasm memory, which the garbage collector never frees.
    const resvg = new Resvg(
      putBackImages(dropPlainClips(inlineGradients(svg))),
    );
    try {
      const image = resvg.render();
      try {
        return image.asPng() as Uint8Array<ArrayBuffer>;
      } finally {
        image.free();
      }
    } finally {
      resvg.free();
    }
  };
}
