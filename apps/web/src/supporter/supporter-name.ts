import type { Html } from "effect/ui/html";

import type { NamePerks } from "@runeprofile/domain/perks";
import { StyledName } from "@runeprofile/ui/styled-name";

import { Badge } from "./badge.ts";

/** A name with everything a supporter gets on it. Goes in a flex row. */
export const SupporterName = <M>(
  h: Html.H<M>,
  options: {
    readonly username: string;
    readonly perks: NamePerks | null;
    readonly badgeSize?: number;
    readonly class?: string;
    /** For a name that is cut when there is no room for all of it. */
    readonly title?: string;
    /** Where the same player can be named more than once. */
    readonly key?: string | undefined;
  },
) => {
  const { username, perks, badgeSize = 14, title, key = username } = options;
  return [
    StyledName(h, { username, effect: perks?.nameEffect })
      .attr("title", title)
      .class(options.class),
    perks &&
      Badge(h, {
        key: `badge-${key}`,
        props: { badge: perks.badge, size: badgeSize },
      }),
  ];
};
