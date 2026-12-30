import type { Html } from "effect/ui/html";

export const pngUrl = (base64: string) => `data:image/png;base64,${base64}`;

/** A small picture from the game, kept sharp when it is scaled. */
export const GameIcon = <M>(
  h: Html.H<M>,
  options: {
    readonly src: string;
    readonly alt: string;
    readonly size: number;
  },
) =>
  h.img
    .attrs({ src: options.src, alt: options.alt })
    .class("object-contain")
    .style({
      width: `${options.size}px`,
      height: `${options.size}px`,
      imageRendering: "pixelated",
    });
