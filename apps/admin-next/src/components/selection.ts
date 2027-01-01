import { Array } from "effect";

interface Selection<Id> {
  readonly selected: ReadonlyArray<Id>;
  readonly last: Id | null;
}

/**
 * Of what is selected, what is still in the list. The rest can't be seen
 * anymore, so nothing may happen to it.
 */
export const shownOf = <Id>(
  selected: ReadonlyArray<Id>,
  ids: ReadonlyArray<Id>,
): ReadonlyArray<Id> => Array.intersection(selected, ids);

/** With shift, everything between this row and the one before it joins in. */
export const select = <Id>(
  ids: ReadonlyArray<Id>,
  { last, selected: before }: Selection<Id>,
  id: Id,
  withShift: boolean,
): Selection<Id> => {
  const selected = shownOf(before, ids);
  const from = last === null ? -1 : ids.indexOf(last);
  const to = ids.indexOf(id);
  if (withShift && from >= 0) {
    const range = ids.slice(Math.min(from, to), Math.max(from, to) + 1);
    return { selected: Array.union(selected, range), last: id };
  }
  return {
    selected: selected.includes(id)
      ? selected.filter((other) => other !== id)
      : [...selected, id],
    last: id,
  };
};

export const selectAll = <Id>(
  ids: ReadonlyArray<Id>,
  { selected }: Selection<Id>,
): Selection<Id> => ({
  selected: shownOf(selected, ids).length === ids.length ? [] : ids,
  last: null,
});
