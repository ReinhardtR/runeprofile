import { describe, expect, test } from "vitest";

import { escapeHtml, parseHtml } from "./parse-html";

describe("parseHtml", () => {
  test("turns markup into elements with camel-cased styles", () => {
    expect(
      parseHtml(
        `<div style="display: flex; font-size: 12px;"><span>hi</span></div>`,
      ),
    ).toEqual({
      type: "div",
      props: {
        style: { display: "flex", fontSize: "12px" },
        children: [{ type: "span", props: { children: ["hi"] } }],
      },
    });
  });

  test("drops whitespace between tags but keeps it in text", () => {
    const { children } = parseHtml(`
      <div>
        <span>a </span>
        <span>b</span>
      </div>
    `).props;
    expect(children).toHaveLength(2);
    expect(children[0]).toMatchObject({ props: { children: ["a "] } });
  });

  test("keeps a data URI in a style whole", () => {
    const url = "url(data:image/png;base64,AA==)";
    expect(
      parseHtml(`<div style="background-image: ${url}; opacity: 1"></div>`)
        .props.style,
    ).toEqual({ backgroundImage: url, opacity: "1" });
  });

  test("escaped text comes out as it was written", () => {
    const text = `<b> & "&lt;"`;
    expect(
      parseHtml(`<span>${escapeHtml(text)}</span>`).props.children,
    ).toEqual([text]);
  });

  test("reads an image's size as numbers", () => {
    expect(
      parseHtml(`<img src="data:," width="8" height="4.5" />`).props,
    ).toEqual({ src: "data:,", width: 8, height: 4.5, children: [] });
  });

  test.each([
    ["an unclosed tag", "<div><span></span>"],
    ["a mismatched tag", "<div><span></div></span>"],
    ["two roots", "<div></div><div></div>"],
    ["text outside an element", "hi"],
    ["an unknown attribute", `<div class="a"></div>`],
    ["an image without a size", `<img src="data:," />`],
    ["nothing", " "],
  ])("throws on %s", (_, html) => {
    expect(() => parseHtml(html)).toThrow();
  });
});
