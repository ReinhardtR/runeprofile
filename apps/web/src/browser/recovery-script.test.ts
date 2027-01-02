import { expect, it } from "@effect/vitest";
import fs from "node:fs";
import { runInNewContext } from "node:vm";

const page = fs.readFileSync(
  new URL("../../index.html", import.meta.url),
  "utf8",
);
const [, script = ""] = page.match(/<script>([^]*?)<\/script>/) ?? [];

const ORIGIN = "https://site.test";

/** Runs the script in a page with one stylesheet, which is still on its way. */
const open = () => {
  const window = new EventTarget();
  const stylesheet = {
    tagName: "LINK",
    rel: "stylesheet",
    href: `${ORIGIN}/assets/index.css`,
    sheet: null as null | { cssRules: ReadonlyArray<string> },
  };
  const saved = new Map<string, string>();
  const reloads: Array<string> = [];
  runInNewContext(script, {
    addEventListener: window.addEventListener.bind(window),
    getComputedStyle: () => ({
      getPropertyValue: () => (stylesheet.sheet ? "black" : ""),
    }),
    document: { documentElement: {}, querySelectorAll: () => [stylesheet] },
    location: { origin: ORIGIN, reload: () => reloads.push("reload") },
    sessionStorage: {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    },
  });
  const hear = (type: string, target?: object) =>
    window.dispatchEvent(
      Object.defineProperty(new Event(type), "target", { value: target }),
    );
  return { hear, stylesheet, reloads };
};

it("waits for a stylesheet that comes in after the document, as in Safari", () => {
  const { hear, stylesheet, reloads } = open();
  hear("DOMContentLoaded");
  stylesheet.sheet = { cssRules: ["html {}"] };
  hear("load");
  expect(reloads).toEqual([]);
});

it("reloads once for a stylesheet that isn't there", () => {
  const { hear, stylesheet, reloads } = open();
  hear("error", stylesheet);
  hear("load");
  expect(reloads).toEqual(["reload"]);
});

it("reloads for one that failed before anyone could hear it", () => {
  const { hear, reloads } = open();
  hear("load");
  expect(reloads).toEqual(["reload"]);
});

it("reloads for the code of a page that is gone", () => {
  const { hear, stylesheet, reloads } = open();
  stylesheet.sheet = { cssRules: ["html {}"] };
  hear("load");
  hear("code-missing");
  expect(reloads).toEqual(["reload"]);
});
