import { Effect } from "effect";
import { Mount } from "effect/ui";

const READY = "part-ready";

const buttonAt = ({ target }: Event) =>
  target instanceof Element ? target.closest("button") : null;

/**
 * Effect drops the clicks on what waits for its code. This remembers them, for
 * the parts of the element with `PressAgain`.
 */
export const rememberPresses = (element: HTMLElement) => {
  const waiting = new Set<HTMLButtonElement>();
  const ready = new WeakSet<EventTarget>();
  element.addEventListener("click", (event) => {
    const button = buttonAt(event);
    if (!button || event.composedPath().some((part) => ready.has(part))) return;
    waiting.delete(button);
    waiting.add(button);
  });
  element.addEventListener(READY, ({ target: part }) => {
    if (!(part instanceof Element)) return;
    ready.add(part);
    const pressed = [...waiting].filter((button) => part.contains(button));
    pressed.forEach((button) => waiting.delete(button));
    pressed.at(-1)?.click();
  });
};

/** On a part of the page: does the last click that came too early after all. */
export const PressAgain = Mount.make("PressAgain", {}, (part: HTMLElement) =>
  Effect.sync(() =>
    part.dispatchEvent(new CustomEvent(READY, { bubbles: true })),
  ).pipe(Effect.andThen(Effect.never)),
);
