import React from "react";

import type { PanelTheme } from "@runeprofile/runescape";

const PanelThemeContext = React.createContext<PanelTheme | undefined>(
  undefined,
);

/** Gives every panel inside it a supporter's frame. */
export const PanelThemeProvider = PanelThemeContext.Provider;

/**
 * Draws the frame to the panel's size, and again when that changes. Until it's
 * ready the panel keeps the default one, which takes up the same space.
 */
export function usePanelFrame(ref: React.RefObject<HTMLElement | null>) {
  const theme = React.use(PanelThemeContext);
  const seed = React.useId();
  const [frame, setFrame] = React.useState<{
    theme: PanelTheme;
    borderImage: string;
  }>();

  React.useEffect(() => {
    const panel = ref.current;
    if (!theme || !panel) return;

    let isCurrent = true;
    let size = "";
    let shownUrl: string | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const draw = async () => {
      // Layout sizes, since the profile can be zoomed.
      const { offsetWidth: width, offsetHeight: height } = panel;
      const drawnFor = `${width}x${height}`;
      if (!width || !height || drawnFor === size) return;
      size = drawnFor;
      const { drawPanelFrame } =
        await import("~/features/supporter/panel-frames/draw");
      const { url, borderImage } = await drawPanelFrame(theme, {
        width,
        height,
        seed,
      });
      if (!isCurrent || size !== drawnFor) return URL.revokeObjectURL(url);
      if (shownUrl) URL.revokeObjectURL(shownUrl);
      shownUrl = url;
      setFrame({ theme, borderImage });
    };
    const drawOrLog = () =>
      draw().catch((error) => console.error("Couldn't draw the frame.", error));

    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      // The old frame stretches along while the window is being resized.
      timer = setTimeout(drawOrLog, size ? 150 : 0);
    });
    observer.observe(panel);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
      observer.disconnect();
      if (shownUrl) URL.revokeObjectURL(shownUrl);
    };
  }, [ref, theme, seed]);

  return frame && frame.theme === theme ? frame.borderImage : undefined;
}
