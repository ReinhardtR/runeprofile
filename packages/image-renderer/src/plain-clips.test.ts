import { expect, test } from "vitest";

import { dropPlainClips } from "./plain-clips";

const clip = (id: string, inside: string) =>
  `<clipPath id="${id}">${inside}</clipPath>`;
const image = (more: string) =>
  `<image x="10" y="20" width="30" height="40" href="a.png"${more}/>`;
const BOX = '<rect x="10" y="20" width="30" height="40"/>';

test("an image isn't clipped to its own box", () => {
  const mask = `<mask id="b">${BOX.replace("/>", ' fill="#fff"/>')}</mask>`;
  const before = clip("a", BOX) + mask;
  const clips = ' clip-path="url(#a)" mask="url(#b)"';
  expect(dropPlainClips(before + image(clips))).toBe(before + image(""));
});

test.each([
  ["round corners", '<path x="10" y="20" width="30" height="40" d="M1,1"/>'],
  ["a smaller box", '<rect x="10" y="20" width="30" height="39"/>'],
  ["more than a box", BOX + BOX],
])("an image stays clipped to %s", (_, inside) => {
  const svg = clip("a", inside) + image(' clip-path="url(#a)"');
  expect(dropPlainClips(svg)).toBe(svg);
});
