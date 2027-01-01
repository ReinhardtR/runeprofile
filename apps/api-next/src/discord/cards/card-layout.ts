import { Array, type Effect } from "effect";

import type { Badge } from "@runeprofile/domain/perks";
import { escapeHtml } from "@runeprofile/image-renderer/html";
import { badgeHtml } from "@runeprofile/runescape/badge-art";

import type { ActivityOwner } from "../embeds.ts";
import type { Topic } from "../topics.ts";
import assets from "./card-assets.json";
import {
  type CardContent,
  type Color,
  type ManyContent,
  type OneContent,
  type TextColor,
  type Theme,
  logo,
  png,
} from "./card-content.ts";
import { measure } from "./fonts.ts";

/**
 * In pixels, for one activity. Discord shows it at about half that, which keeps
 * it sharp on every screen. Larger only takes longer to draw.
 */
export const CARD = { width: 800, height: 231 };

/** Everything below is in units, of which a card is 720 wide. */
const PIXELS_PER_UNIT = CARD.width / 720;
const toPixels = (units: number) => units * PIXELS_PER_UNIT;
const px = (units: number) => `${toPixels(units)}px`;

const RADIUS = 10;
const BORDER = 2;
/** Left of it is the player. */
const CONTENT = { left: 258, right: 26 };
/** Between the name and the link. Fits a title of two lines. */
const BAND = { top: 55, height: 118 };
const PANEL = { border: 2, paddingX: 19, paddingY: 13, gap: 15 };
const ICON_SIZE = 64;
const SUBTITLE = { size: 23, lineHeight: 1.1, top: 3 };
const TITLE_LINE_HEIGHT = 1.05;
const VALUE_SIZE = 52;

/** The panel with many tiles, from below the name down to the link. */
const MANY = { top: 60, bottom: 45, paddingX: 14, paddingY: 13 };
const HEADING = { height: 30, titleSize: 25, bottom: 8 };
const TILE = { width: 46, height: 42, gap: 5, icon: 35, valueSize: 18 };
const TILES_PER_ROW = 8;

export const sizeOf = (content: CardContent) => {
  if (!("tiles" in content)) return CARD;
  const rows = Math.ceil(content.tiles.length / TILES_PER_ROW);
  const units =
    MANY.top +
    2 * (PANEL.border + MANY.paddingY) +
    HEADING.height +
    HEADING.bottom +
    rows * TILE.height +
    (rows - 1) * TILE.gap +
    MANY.bottom;
  return { width: CARD.width, height: Math.round(toPixels(units)) };
};

const roomForText = (valueWidth: number) =>
  720 -
  CONTENT.left -
  CONTENT.right -
  2 * (PANEL.border + PANEL.paddingX) -
  ICON_SIZE -
  PANEL.gap * (valueWidth > 0 ? 2 : 1) -
  valueWidth -
  // Or a text that just fits still wraps.
  2;

const TITLE_SIZES = [32, 29, 26, 23, 21];
const MIN_TITLE_SIZE = 21;
const MAX_WRAPPED_SIZE = Math.floor(
  (BAND.height -
    2 * (PANEL.border + PANEL.paddingY) -
    SUBTITLE.size * SUBTITLE.lineHeight -
    SUBTITLE.top) /
    (2 * TITLE_LINE_HEIGHT),
);

const shorten = (
  text: string,
  weight: "regular" | "bold",
  size: number,
  room: number,
) => {
  if (measure(text, weight, size) <= room) return text;
  let end = text.length;
  while (end > 1 && measure(`${text.slice(0, end)}...`, weight, size) > room) {
    end -= 1;
  }
  return `${text.slice(0, end).trimEnd()}...`;
};

/** One line when that fits, then two, and only then the end is cut off. */
const fitTitle = (title: string, room: number, canWrap: boolean) => {
  const widthAt = (size: number) => measure(title, "bold", size);
  const size =
    TITLE_SIZES.find((size) => widthAt(size) <= room) ??
    TITLE_SIZES.find(
      (size) =>
        canWrap &&
        size <= MAX_WRAPPED_SIZE &&
        // Words don't fill a line to the end.
        widthAt(size) <= room * 1.9,
    );
  return size === undefined
    ? {
        title: shorten(title, "bold", MIN_TITLE_SIZE, room),
        size: MIN_TITLE_SIZE,
      }
    : { title, size };
};

const rgba = ([red, green, blue]: Color, alpha: number) =>
  `rgba(${red},${green},${blue},${alpha})`;

const SHADOW = `text-shadow: ${px(2)} ${px(2)} 0 rgba(0,0,0,0.9);`;
/** With a black line around it, for on top of the player. */
const OUTLINE = `text-shadow: ${px(1)} 0 0 #000, -${px(1)} 0 0 #000, 0 ${px(1)} 0 #000, 0 -${px(1)} 0 #000, ${px(2)} ${px(2)} 0 rgba(0,0,0,0.9);`;

/** A list of colors goes over the letters. A gradient can't be drawn in text. */
const textIn = (color: TextColor, text: string, style: string) => {
  if (typeof color === "string") {
    return `<span style="color: ${color}; ${style}">${escapeHtml(text)}</span>`;
  }
  // A space goes with the letter before it: alone it would disappear.
  const letters = text.match(/\S\s*/g) ?? [];
  return letters
    .map(
      (letter, i) =>
        `<span style="color: ${color[i % color.length]}; font-weight: 700; white-space: pre; ${style}">${escapeHtml(letter)}</span>`,
    )
    .join("");
};

/**
 * With corners of its own. `overflow: hidden` on the card would take longer to
 * draw than all the rest.
 */
const FULL_SIZE = `position: absolute; left: 0; top: 0; width: 100%; height: 100%; border-radius: ${px(RADIUS)};`;

const layer = (style: string) =>
  `<div style="display: flex; ${FULL_SIZE} ${style}"></div>`;

const gradient = (css: string) => layer(`background-image: ${css};`);

/** A tile of another size than whole pixels shows as a grid. */
const TEXTURE_SIZE = "60px";

const background = ({ accent, isFlashy, sheen }: Theme) =>
  [
    layer(
      `background-image: url(${png(assets.texture)}); background-repeat: repeat; background-size: ${TEXTURE_SIZE} ${TEXTURE_SIZE}; opacity: ${isFlashy ? 0.55 : 0.5};`,
    ),
    ...(isFlashy
      ? [
          `linear-gradient(105deg, ${rgba(accent, 0.22)} 0%, ${rgba(accent, 0.22 / 3)} 39%, rgba(0,0,0,0) 65%)`,
          "linear-gradient(to left, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0) 36%)",
          "linear-gradient(to top, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0) 24%)",
        ]
      : [
          `linear-gradient(105deg, ${rgba(accent, 0.16)} 0%, ${rgba(accent, 0.05)} 30%, rgba(0,0,0,0) 55%)`,
          "linear-gradient(to left, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 30%)",
        ]
    ).map(gradient),
    ...(sheen === undefined ? [] : [gradient(sheen)]),
  ].join("");

const accountIcons: {
  readonly [accountType: string]: {
    readonly data: string;
    readonly width: number;
    readonly height: number;
  };
} = assets.accountTypeIcons;

/** The icons are saved at twice their size. */
const accountIcon = (key: string | undefined) => {
  const icon = key === undefined ? undefined : accountIcons[key];
  if (!icon) return "";
  const width = Math.round(toPixels(icon.width / 2));
  const height = Math.round(toPixels(icon.height / 2));
  return `<img src="${png(icon.data)}" width="${width}" height="${height}" style="align-self: center;" />`;
};

/** The player as a `data:` URL, as large as a card of that height. */
export type Portrait = (height: number) => Effect.Effect<string>;

export interface CardDetails extends ActivityOwner {
  readonly badge: Badge | undefined;
  readonly portrait: Portrait;
  readonly topic: Topic;
}

const PANEL_STYLE = `display: flex; background-color: rgba(0,0,0,0.7); border-style: solid; border-width: ${px(PANEL.border)}; border-color: rgba(255,255,255,0.06); border-radius: ${px(6)};`;

const panelOfOne = ({ theme, icon, value, ...content }: OneContent) => {
  const { accent, subtitleColor = "#9f9f9f" } = theme;
  const room = roomForText(value ? measure(value, "bold", VALUE_SIZE) : 0);
  const { title, size } = fitTitle(content.title, room, !value);
  const subtitle = shorten(
    content.subtitle,
    typeof subtitleColor === "string" ? "regular" : "bold",
    SUBTITLE.size,
    room,
  );
  return `
    <div style="display: flex; flex-direction: column; justify-content: center; position: absolute; left: 0; right: 0; top: ${px(BAND.top)}; height: ${px(BAND.height)};">
      <div style="${PANEL_STYLE} align-items: center; gap: ${px(PANEL.gap)}; padding: ${px(PANEL.paddingY)} ${px(PANEL.paddingX)};">
        <div style="display: flex; align-items: center; justify-content: center; width: ${px(ICON_SIZE)}; height: ${px(ICON_SIZE)}; background-color: rgba(255,255,255,0.08); border-radius: ${px(6)}; border: ${px(1)} solid rgba(255,255,255,0.06);">
          <img src="${icon}" width="${toPixels(48)}" height="${toPixels(48)}" />
        </div>
        <div style="display: flex; flex-direction: column; gap: ${px(SUBTITLE.top)}; flex: 1;">
          <span style="font-size: ${px(size)}; font-weight: 700; color: #e2e2e2; line-height: ${TITLE_LINE_HEIGHT}; ${SHADOW}">${escapeHtml(title)}</span>
          <div style="display: flex;">${textIn(subtitleColor, subtitle, `font-size: ${px(SUBTITLE.size)}; line-height: ${SUBTITLE.lineHeight}; ${SHADOW}`)}</div>
        </div>
        ${value ? `<span style="font-size: ${px(VALUE_SIZE)}; font-weight: 700; color: ${rgba(accent, 1)}; line-height: 1; ${SHADOW}">${value}</span>` : ""}
      </div>
    </div>`;
};

const tileOf = ({ icon, value }: ManyContent["tiles"][number]) => `
  <div style="display: flex; position: relative; align-items: center; justify-content: center; width: ${px(TILE.width)}; height: ${px(TILE.height)}; background-color: rgba(255,255,255,0.08); border-radius: ${px(5)};">
    <img src="${icon}" width="${toPixels(TILE.icon)}" height="${toPixels(TILE.icon)}" style="object-fit: contain;" />
    ${value ? `<span style="position: absolute; right: ${px(3)}; bottom: ${px(1)}; font-size: ${px(TILE.valueSize)}; font-weight: 700; color: #ffff00; line-height: 1; ${OUTLINE}">${value}</span>` : ""}
  </div>`;

const panelOfMany = ({ theme, title, tiles }: ManyContent) => `
  <div style="${PANEL_STYLE} flex-direction: column; gap: ${px(TILE.gap)}; position: absolute; left: 0; right: 0; top: ${px(MANY.top)}; padding: ${px(MANY.paddingY)} ${px(MANY.paddingX)};">
    <div style="display: flex; align-items: center; justify-content: space-between; height: ${px(HEADING.height)}; margin-bottom: ${px(HEADING.bottom - TILE.gap)};">
      <span style="font-size: ${px(HEADING.titleSize)}; font-weight: 700; color: #e2e2e2; line-height: 1; ${SHADOW}">${title}</span>
      <span style="font-size: ${px(HEADING.height)}; font-weight: 700; color: ${rgba(theme.accent, 1)}; line-height: 1; ${SHADOW}">+${tiles.length}</span>
    </div>
    ${Array.chunksOf(tiles, TILES_PER_ROW)
      .map(
        (row) =>
          `<div style="display: flex; gap: ${px(TILE.gap)};">${row.map(tileOf).join("")}</div>`,
      )
      .join("")}
  </div>`;

/** The card as HTML, of the kind that `image-renderer` draws. */
export const layoutOf = (
  { username, accountType, badge }: CardDetails,
  content: CardContent,
  portrait: string,
) => {
  const { theme } = content;
  const { accent, nameColor } = theme;
  const { width, height } = sizeOf(content);
  const edge =
    theme.edge ??
    `linear-gradient(to bottom, ${rgba(accent, 0.55)}, ${rgba(accent, 0.2)})`;

  return `
    <div style="display: flex; position: relative; width: ${width}px; height: ${height}px; background-color: #0d0d0c; font-family: 'RuneScape'; border-radius: ${px(RADIUS)};">
      ${background(theme)}
      <img src="${portrait}" width="${width}" height="${height}" style="${FULL_SIZE}" />
      <div style="display: flex; position: absolute; left: ${px(BORDER)}; top: ${px(BORDER)}; bottom: ${px(BORDER)}; width: ${px(3)}; border-radius: ${px(RADIUS)} 0 0 ${px(RADIUS)}; background-image: ${edge};"></div>
      ${layer(`border: ${px(BORDER)} solid #3b3831;`)}

      <div style="display: flex; position: absolute; left: ${px(CONTENT.left)}; top: 0; bottom: 0; right: ${px(CONTENT.right)};">
        <div style="display: flex; flex-direction: column; position: absolute; left: 0; right: 0; top: ${px(16)};">
          <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
            <div style="display: flex; align-items: center; gap: ${px(11)};">
              ${accountIcon(accountType?.key)}
              <div style="display: flex;">${textIn(nameColor, username, `font-size: ${px(35)}; font-weight: 700; line-height: 1; ${OUTLINE}`)}</div>
              ${badge ? badgeHtml(badge, toPixels(26)) : ""}
            </div>
            <img src="${logo}" width="${toPixels(32)}" height="${toPixels(32)}" style="opacity: 0.9;" />
          </div>
        </div>

        ${"tiles" in content ? panelOfMany(content) : panelOfOne(content)}

        <div style="display: flex; flex-direction: column; position: absolute; left: 0; right: 0; bottom: ${px(16)};">
          <div style="display: flex; align-items: center; justify-content: flex-end;">
            <span style="font-size: ${px(19)}; color: #8b8b82; line-height: 1; ${OUTLINE}">runeprofile.com/${escapeHtml(username)}</span>
          </div>
        </div>
      </div>
    </div>`;
};
