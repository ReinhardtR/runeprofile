/// <reference path="./wasm.d.ts" />
import resvgWasm from "@resvg/resvg-wasm/index_bg.wasm";
import yogaWasm from "yoga-wasm-web/dist/yoga.wasm";

import { type RenderOptions, createRenderer } from "./render";

export type { RenderOptions } from "./render";

const render = createRenderer({ resvg: resvgWasm, yoga: yogaWasm });

/**
 * Draws an HTML string as a PNG. See parse-html.ts for the HTML it takes;
 * the CSS is whatever satori supports, which is flexbox only.
 */
export const renderPng = (html: string, options: RenderOptions) =>
  render(html, options);
