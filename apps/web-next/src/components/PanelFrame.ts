import { Effect, Queue, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { PanelTheme } from "@runeprofile/runescape";

import * as Profile from "../api/Profile.ts";

const observeSize = (node: HTMLElement, onResize: () => void) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const observer = new ResizeObserver(onResize);
      observer.observe(node);
      return observer;
    }),
    (observer) => Effect.sync(() => observer.disconnect()),
  );

const DrawFrame = Mount.make(
  "DrawFrame",
  { args: { theme: Profile.PanelTheme, seed: Schema.String } },
  Effect.fnUntraced(
    function* (canvas: HTMLCanvasElement, { theme, seed }) {
      const panel = canvas.parentElement;
      if (!panel) return yield* Effect.never;

      const { drawPanelFrame } = yield* Effect.promise(
        () => import("../supporter/panel-frames/draw.ts"),
      );
      const widened = yield* Queue.make<void>();
      const drawn = { width: 0, height: 0 };

      const draw = () => {
        // Layout sizes, since the profile can be zoomed.
        const { offsetWidth: width, offsetHeight: height } = panel;
        if (!width || !height) return;
        if (width === drawn.width && height === drawn.height) return;
        Object.assign(drawn, { width, height });
        drawPanelFrame(canvas, theme, { width, height, seed });
        canvas.dataset.drawn = "";
      };

      // While the window is being resized the old frame stretches along. New
      // content only changes the height, and is drawn before it shows.
      yield* observeSize(panel, () => {
        if (drawn.width && panel.offsetWidth !== drawn.width) {
          Queue.offerUnsafe(widened, undefined);
        } else {
          draw();
        }
      });
      yield* Stream.fromQueue(widened).pipe(
        Stream.debounce("150 millis"),
        Stream.runForEach(() => Effect.sync(draw)),
      );
      return yield* Effect.never;
    },
    // Without a canvas the panel has its default frame.
    (effect, canvas) =>
      Effect.onError(effect, () =>
        Effect.sync(() => {
          canvas.className = "hidden";
        }),
      ),
  ),
);

/**
 * A theme's frame, drawn to the size of the panel it's in, and again when that
 * changes. Fades in over the plain edge a themed panel starts with.
 */
export const PanelFrame = <M>(
  h: Html.H<M>,
  options: { readonly theme: PanelTheme; readonly seed: string },
) =>
  h.canvas
    .class("osrs-panel-frame not-data-drawn:opacity-0")
    .attr("aria-hidden", "true")
    .onMount(DrawFrame(options));
