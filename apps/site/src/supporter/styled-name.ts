import type { Html } from "effect/ui/html";

import {
  NAME_EFFECT_COLORS,
  type NameEffect,
  nameGradient,
} from "@runeprofile/runescape";

/** A player's name, in the effect they picked. */
export const StyledName = <M>(
  h: Html.H<M>,
  options: {
    readonly username: string;
    readonly effect: NameEffect | undefined;
  },
) => {
  const { username, effect } = options;
  if (!effect) return h.span(username);
  return h.span
    .class("name-effect")
    .style({
      "--name-gradient": nameGradient(effect),
      "--name-glow": NAME_EFFECT_COLORS[effect].glow,
    })
    .children(username);
};
