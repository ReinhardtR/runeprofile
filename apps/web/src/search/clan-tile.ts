import type { Html } from "effect/ui/html";

import { clanImageUrl } from "../clan/branding.ts";

const SIZES = { normal: "size-8.5 text-xs", large: "size-15 text-heading" };

/** The first letters of its first two words. */
const initialsOf = (name: string) =>
  name
    .split(/[\s-]+/)
    .slice(0, 2)
    .map((word) => word.slice(0, 1).toUpperCase())
    .join("");

/** The logo of a clan, or its letters. */
export const ClanTile = <M>(
  h: Html.H<M>,
  options: {
    readonly name: string;
    readonly isSupporter?: boolean;
    readonly logo?: string | null;
    readonly size?: keyof typeof SIZES;
  },
) => {
  const { name, isSupporter, logo, size = "normal" } = options;
  const url = clanImageUrl(logo ?? null);
  return h.span
    .class(
      "grid shrink-0 place-items-center overflow-hidden rounded-control font-bold select-none",
      SIZES[size],
      url
        ? "bg-card"
        : isSupporter
          ? "bg-picked text-mark"
          : "bg-muted text-muted-foreground",
    )
    .attr("aria-hidden", "true")
    .children(
      url
        ? h.img
            .attrs({ src: url, alt: "", loading: "lazy" })
            .class("size-full object-cover")
        : initialsOf(name),
    );
};
