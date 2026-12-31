import type { Html } from "effect/ui/html";

/** A small picture from the game, kept sharp when it is scaled unless it is smooth. */
export const GameIcon = <M>(
  h: Html.H<M>,
  options: {
    /** Nothing is drawn without one: new ranks can come before their icon. */
    readonly src: string | undefined;
    readonly alt: string;
    readonly size: number;
    readonly isSmooth?: boolean | undefined;
    readonly class?: string | undefined;
  },
) =>
  options.src &&
  h.img
    .attrs({ src: options.src, alt: options.alt })
    .class("object-contain", options.class)
    .style({
      width: `${options.size}px`,
      height: `${options.size}px`,
      imageRendering: options.isSmooth ? "auto" : "pixelated",
    });
