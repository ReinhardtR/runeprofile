import type { Html } from "effect/ui/html";

import type { Competitor } from "@runeprofile/contract/site/competitions";

import { noProfileClass } from "../clan/without-profile.ts";
import { PlayerName } from "../supporter/player-name.ts";

type Named = Pick<Competitor, "username" | "profile">;

const NO_RANK = { icon: null };

/** A player with their face, or only the name of who has no RuneProfile. */
export const CompetitorName = <M>(
  h: Html.H<M>,
  { username, profile }: Named,
  options: {
    /** Of the place that it's in: the same player can be in several. */
    readonly in: string;
    /** In the size of the text. */
    readonly class: string;
    readonly hasFace?: boolean;
  },
) => {
  const key = `${options.in}-${username}`;
  const { hasFace = true } = options;
  return profile
    ? PlayerName(h, {
        username,
        ...profile,
        rank: NO_RANK,
        key,
        hasFace,
      }).class(options.class, "relative")
    : h.span
        .class(noProfileClass, options.class, "relative min-w-0 truncate")
        .children(username);
};
