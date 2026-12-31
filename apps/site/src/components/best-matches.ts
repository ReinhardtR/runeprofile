import { Array, Order, pipe } from "effect";

const plain = (text: string) => text.toLowerCase().replace(/[\s-]/g, " ");

const count = (text: string, characters: RegExp) =>
  text.match(characters)?.length ?? 0;

/** What a letter is worth, `from` being the first one it could have been. */
const worth = (name: string, index: number, from: number) => {
  if (index === from) return 1;
  const before = name.charAt(index - 1);
  const skipped = from === 0 ? "" : name.slice(from, index - 1);
  if (/[("&.]/.test(before)) return 0.8 * 0.999 ** count(skipped, /[("&.]/g);
  if (/[\s-]/.test(before)) return 0.9 * 0.999 ** count(skipped, /[\s-]/g);
  return 0.17 * 0.999 ** (from === 0 ? 0 : index - from);
};

/**
 * How well a query fits a name, from 0 to 1. Its letters only have to be in the
 * name in the same order, so "tob" finds "Theatre of Blood". Those that start a
 * word or follow each other count for more.
 */
const scoreOf = (name: string, query: string) => {
  const letters = plain(name);
  const typed = plain(query);
  const known = new Map<string, number>();

  const scoreFrom = (from: number, at: number): number => {
    if (at === typed.length) return from === name.length ? 1 : 0.99;
    const key = `${from},${at}`;
    const earlier = known.get(key);
    if (earlier !== undefined) return earlier;

    const letter = typed.charAt(at);
    const next = typed.charAt(at + 1);
    let best = 0;
    for (
      let index = letters.indexOf(letter, from);
      index >= 0;
      index = letters.indexOf(letter, index + 1)
    ) {
      const capital = name.charAt(index) === query.charAt(at) ? 1 : 0.9999;
      const score =
        scoreFrom(index + 1, at + 1) * worth(name, index, from) * capital;
      const before = letters.charAt(index - 1);
      const isSwapped = score < 0.1 && before === next;
      const isDoubled = next === letter && before !== letter;
      const typo =
        isSwapped || isDoubled ? scoreFrom(index + 1, at + 2) * 0.1 : 0;
      best = Math.max(best, score, typo);
    }
    known.set(key, best);
    return best;
  };
  return scoreFrom(0, 0);
};

/** What fits the query, the best first. */
export const bestMatches = <A>(
  items: ReadonlyArray<A>,
  nameOf: (item: A) => string,
  query: string,
) =>
  pipe(
    items,
    Array.map((item) => ({ item, score: scoreOf(nameOf(item), query) })),
    Array.filter(({ score }) => score > 0),
    Array.sortWith(({ score }) => score, Order.flip(Order.Number)),
    Array.map(({ item }) => item),
  );
