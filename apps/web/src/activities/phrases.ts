import type { Html } from "effect/ui/html";

import { newTab, wikiUrl } from "../components/external-links.ts";

interface Thing {
  readonly thing: string;
  /** Links the thing to its page on the wiki. */
  readonly isLinked?: boolean;
  readonly isMilestone?: boolean;
}

/** A piece of a sentence: plain, or something from the game that stands out. */
export type Phrase = string | Thing;

export const thing = (thing: string): Phrase => ({ thing });
export const linked = (thing: string): Phrase => ({ thing, isLinked: true });

export const PhraseText = <M>(h: Html.H<M>, phrase: Phrase) => {
  if (typeof phrase === "string") return h.span(phrase);
  const { thing, isLinked, isMilestone } = phrase;
  return isLinked
    ? h.a
        .attrs({ href: wikiUrl(thing), ...newTab })
        .class("text-mark hover:underline")
        .children(thing)
    : h.span.class("text-mark", isMilestone && "shimmer-text").children(thing);
};

/** A whole sentence, that breaks between any two words. */
export const Sentence = <M>(h: Html.H<M>, sentence: ReadonlyArray<Phrase>) =>
  sentence.flatMap((phrase, index) => [
    index > 0 && " ",
    PhraseText(h, phrase),
  ]);

/** A whole sentence without links, for inside one. */
export const PlainSentence = <M>(
  h: Html.H<M>,
  sentence: ReadonlyArray<Phrase>,
) =>
  sentence.flatMap((phrase, index) => [
    index > 0 && " ",
    typeof phrase === "string"
      ? phrase
      : h.span.class("text-mark").children(phrase.thing),
  ]);

export const thingsIn = (sentence: ReadonlyArray<Phrase>) =>
  sentence.filter((phrase) => typeof phrase !== "string");
