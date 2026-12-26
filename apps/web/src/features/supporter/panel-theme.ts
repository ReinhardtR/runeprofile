import React from "react";

import { PanelTheme } from "@runeprofile/runescape";

const FILES = import.meta.glob<string>("~/core/assets/panel-themes/*/*.png", {
  eager: true,
  import: "default",
});

/** One of a theme's sprites. They mirror the default ones in assets/osrs. */
export const panelThemeUrl = (theme: PanelTheme, sprite: string) =>
  FILES[`/src/core/assets/panel-themes/${theme}/${sprite}.png`];

/** Redraws every panel, button and scrollbar inside the element. */
export function panelThemeStyle(theme?: PanelTheme) {
  if (!theme) return undefined;
  const url = (sprite: string) => `url("${panelThemeUrl(theme, sprite)}")`;
  return {
    "--osrs-frame": `${url("frame")} 72 / 36px round`,
    "--osrs-stone": url("stone"),
    "--osrs-plate": url("plate"),
    "--osrs-button": url("button"),
    "--osrs-button-hover": url("button-hover"),
    "--osrs-scroll-track": url("scroll-track"),
    "--osrs-scroll-thumb": url("scroll-thumb"),
    "--osrs-scroll-up": url("scroll-up"),
    "--osrs-scroll-down": url("scroll-down"),
  } as React.CSSProperties;
}
