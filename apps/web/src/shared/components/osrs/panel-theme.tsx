import React from "react";

import type { PanelTheme } from "@runeprofile/runescape";

import "~/features/supporter/panel-themes.css";
import { cn } from "~/shared/utils";

const PanelThemeContext = React.createContext<PanelTheme | undefined>(
  undefined,
);

/** Gives every panel inside it a supporter's theme. */
export const PanelThemeProvider = PanelThemeContext.Provider;

/**
 * The theme to put in `data-panel-theme`, which gives an element and everything
 * in it the theme's stone, buttons and scrollbars.
 */
export const usePanelTheme = () => React.use(PanelThemeContext);

/**
 * A theme's frame, drawn to the size of the panel it's in, and again when that
 * changes. Fades in over the plain edge a themed panel starts with.
 */
export function PanelFrame({ theme }: { theme: PanelTheme }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const seed = React.useId();
  const [isDrawn, setIsDrawn] = React.useState(false);

  React.useEffect(() => {
    const canvas = ref.current;
    const panel = canvas?.parentElement;
    if (!canvas || !panel) return;

    let isCurrent = true;
    let size = "";
    let timer: ReturnType<typeof setTimeout> | undefined;

    const draw = async () => {
      const { drawPanelFrame } =
        await import("~/features/supporter/panel-frames/draw");
      // Layout sizes, since the profile can be zoomed.
      const { offsetWidth: width, offsetHeight: height } = panel;
      const drawnFor = `${width}x${height}`;
      if (!isCurrent || !width || !height || drawnFor === size) return;
      size = drawnFor;
      drawPanelFrame(canvas, theme, { width, height, seed });
      setIsDrawn(true);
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
    };
  }, [theme, seed]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={cn("osrs-panel-frame", !isDrawn && "opacity-0")}
    />
  );
}
