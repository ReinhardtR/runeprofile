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
  const [state, setState] = React.useState<"waiting" | "drawn" | "failed">(
    "waiting",
  );

  React.useEffect(() => {
    const canvas = ref.current;
    const panel = canvas?.parentElement;
    if (!canvas || !panel) return;

    let observer: ResizeObserver | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isCurrent = true;
    const fail = (error: unknown) => {
      console.error("Couldn't draw the frame.", error);
      if (isCurrent) setState("failed");
    };

    import("~/features/supporter/panel-frames/draw")
      .then(({ drawPanelFrame }) => {
        if (!isCurrent) return;
        let drawn = { width: 0, height: 0 };
        const draw = () => {
          // Layout sizes, since the profile can be zoomed.
          const { offsetWidth: width, offsetHeight: height } = panel;
          if (!width || !height) return;
          if (width === drawn.width && height === drawn.height) return;
          drawn = { width, height };
          try {
            drawPanelFrame(canvas, theme, { width, height, seed });
            setState("drawn");
          } catch (error) {
            fail(error);
          }
        };
        observer = new ResizeObserver(() => {
          clearTimeout(timer);
          // While the window is being resized the old frame stretches along.
          // New content only changes the height, and is drawn before it shows.
          if (drawn.width && panel.offsetWidth !== drawn.width)
            timer = setTimeout(draw, 150);
          else draw();
        });
        observer.observe(panel);
      })
      .catch(fail);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
      observer?.disconnect();
    };
  }, [theme, seed]);

  // Without this the panel has its default frame.
  if (state === "failed") return null;
  return (
    <canvas
      ref={ref}
      aria-hidden
      className={cn("osrs-panel-frame", state === "waiting" && "opacity-0")}
    />
  );
}
