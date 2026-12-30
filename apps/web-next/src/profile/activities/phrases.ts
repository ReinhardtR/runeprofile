import type { Html } from "effect/ui/html";

import { newTab, wikiUrl } from "../../components/external-links.ts";

/** A piece of a sentence: plain, or something from the game that stands out. */
export type Phrase =
  | string
  | {
      readonly thing: string;
      /** Links the thing to its page on the wiki. */
      readonly isLinked?: boolean;
      readonly isMilestone?: boolean;
    };

export const thing = (thing: string): Phrase => ({ thing });
export const linked = (thing: string): Phrase => ({ thing, isLinked: true });

export const PhraseText = <M>(h: Html.H<M>, phrase: Phrase) => {
  if (typeof phrase === "string") return h.span(phrase);
  const { thing, isLinked, isMilestone } = phrase;
  return isLinked
    ? h.a
        .attrs({ href: wikiUrl(thing), ...newTab })
        .class("text-secondary-foreground hover:underline")
        .children(thing)
    : h.span
        .class("text-secondary-foreground", isMilestone && "shimmer-text")
        .children(thing);
};
