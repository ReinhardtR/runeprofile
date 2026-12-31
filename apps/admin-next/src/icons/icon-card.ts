import type { Html } from "effect/ui/html";

import { linkClass } from "@runeprofile/ui/button";

import type { Scale } from "./download-icons.ts";
import type { Icon } from "./icons.ts";

const SIZES: ReadonlyArray<{ readonly scale: Scale; readonly label: string }> =
  [
    { scale: 1, label: "PNG" },
    { scale: 2, label: "2x" },
    { scale: 4, label: "4x" },
  ];

export const IconCard = <M>(
  h: Html.H<M>,
  options: {
    readonly icon: Icon;
    readonly size: number;
    readonly isSelected: boolean;
    readonly onToggle: M;
    readonly onDownload: (scale: Scale) => M;
  },
) => {
  const { icon, isSelected, size } = options;
  return h.li
    .key(icon.name)
    .class(
      "flex w-min flex-col items-center justify-between gap-1.5 rounded-box border bg-card p-2",
    )
    .children(
      h.button
        .class(
          "flex min-w-24 flex-col items-center gap-2 rounded-control p-2 hover:bg-muted aria-pressed:bg-picked",
        )
        .attrs({
          type: "button",
          title: icon.name,
          "aria-pressed": isSelected ? "true" : "false",
        })
        .on("click", () => options.onToggle)
        .children(
          h.img
            .class("object-contain", size > 64 && "[image-rendering:pixelated]")
            .attrs({
              src: `data:image/png;base64,${icon.png}`,
              alt: "",
              width: `${size}`,
              height: `${size}`,
            }),
          h.span
            .class("w-24 text-center text-xs wrap-anywhere")
            .children(icon.name.replaceAll("_", " ")),
        ),
      h.div.class("flex gap-2 text-xs").children(
        SIZES.map(({ label, scale }) =>
          h.button
            .key(label)
            .class(linkClass)
            .attrs({
              type: "button",
              "aria-label": `Download ${icon.name}, ${label}`,
            })
            .on("click", () => options.onDownload(scale))
            .children(label),
        ),
      ),
    );
};
