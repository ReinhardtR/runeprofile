import React from "react";

import { PanelTexture } from "@runeprofile/runescape";

import brick from "~/core/assets/textures/brick.png";
import damask from "~/core/assets/textures/damask.png";
import marble from "~/core/assets/textures/marble.png";
import oak from "~/core/assets/textures/oak.png";
import scales from "~/core/assets/textures/scales.png";

export const PANEL_TEXTURE_URLS: Record<PanelTexture, string> = {
  brick,
  damask,
  marble,
  oak,
  scales,
};

/** Fills every panel inside the element with the texture. */
export const panelTextureStyle = (texture?: PanelTexture) =>
  (texture && {
    "--panel-fill": `url("${PANEL_TEXTURE_URLS[texture]}")`,
  }) as React.CSSProperties | undefined;
