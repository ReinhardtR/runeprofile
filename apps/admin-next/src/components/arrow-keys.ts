import { Effect } from "effect";
import { Component, Mount } from "effect/ui";
import { ListNavigation } from "effect/ui/kit";

const ROW = "[data-row]";
const CONTROL = "a[href], button:not(:disabled), input:not(:disabled)";

const controlsOf = (row: Element) => [
  ...row.querySelectorAll<HTMLElement>(CONTROL),
];

/** In these the arrows move the cursor, or change the number. */
const isTyping = (element: Element | null) =>
  element instanceof HTMLInputElement &&
  element.type !== "checkbox" &&
  element.type !== "search";

/**
 * Up and down go to the same button or link of the row before or after. When
 * a row is gone after a click, they go on from where it was.
 */
export const ArrowKeys = Mount.make("ArrowKeys", {}, (page: HTMLElement) => {
  let place = { row: 0, control: 0 };
  const onKeyDown = (event: KeyboardEvent) => {
    const { activeElement, body } = document;
    if (event.defaultPrevented || isTyping(activeElement)) return;
    if (!ListNavigation.isKey(keyOf(event))) return;
    const rows = [...page.querySelectorAll(ROW)];
    const row = activeElement?.closest(ROW) ?? null;
    const isSearch = activeElement?.matches("input[type=search]") === true;
    if (row === null && activeElement !== body && !isSearch) return;
    if (row === null && !event.key.startsWith("Arrow")) return;
    const isDown = event.key === "ArrowDown";
    const at = row === null ? place.row - (isDown ? 1 : 0) : rows.indexOf(row);
    const to = ListNavigation.target(event.key, {
      at: isSearch ? -1 : at,
      last: rows.length - 1,
      loop: "none",
    });
    const next = to === undefined ? undefined : rows[to];
    if (next === undefined) return;
    const controls = controlsOf(next);
    (controls[place.control] ?? controls[0])?.focus();
    event.preventDefault();
  };
  const onFocus = ({ target }: FocusEvent) => {
    if (!(target instanceof HTMLElement)) return;
    const row = target.closest(ROW);
    if (row === null) return;
    place = {
      row: [...page.querySelectorAll(ROW)].indexOf(row),
      control: controlsOf(row).indexOf(target),
    };
  };
  return Effect.acquireRelease(
    Effect.sync(() => {
      document.addEventListener("keydown", onKeyDown);
      page.addEventListener("focusin", onFocus);
    }),
    () =>
      Effect.sync(() => {
        document.removeEventListener("keydown", onKeyDown);
        page.removeEventListener("focusin", onFocus);
      }),
  ).pipe(Effect.as(Component.noop));
});

const keyOf = (event: KeyboardEvent): ListNavigation.KeyEvent => ({
  key: event.key,
  alt: event.altKey,
  ctrl: event.ctrlKey,
  meta: event.metaKey,
  shift: event.shiftKey,
  composing: event.isComposing,
});
