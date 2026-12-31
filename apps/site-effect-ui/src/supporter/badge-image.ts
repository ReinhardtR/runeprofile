import type { Html } from "effect/ui/html";

import {
  SUPPORTER_BADGES,
  type SupporterBadge,
  badgeSvg,
} from "@runeprofile/runescape";

/**
 * The pixel heart next to a supporter's name, `size` wide. It takes up no
 * height, and a crown sticks out above it, so a badge never moves what is
 * around it.
 */
export const BadgeImage = <M>(
  h: Html.H<M>,
  options: { readonly badge: SupporterBadge; readonly size: number },
) => {
  const { badge, size } = options;
  const heartHeight = (size * 12) / 13;
  return h.img
    .attrs({
      src: `data:image/svg+xml,${encodeURIComponent(badgeSvg(badge))}`,
      alt: SUPPORTER_BADGES[badge],
    })
    .class("absolute left-0 max-w-none")
    .style({ width: `${size}px`, bottom: `${-heartHeight / 2}px` });
};

export const badgeSpace = "relative inline-block h-0 shrink-0 self-center";
