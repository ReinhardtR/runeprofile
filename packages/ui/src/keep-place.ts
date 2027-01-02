import { Effect } from "effect";
import { Component, Mount } from "effect/ui";

const CONTROLS = ":is(a[href], button, summary)";
const DIALOG = "[role=dialog], [role=alertdialog]";

/** The one that `target` is in, then what comes after it, then before it. */
const nearestTo = (target: Element, area: Element) => {
  const all = [...area.querySelectorAll<HTMLElement>(CONTROLS)];
  const at = all.findIndex((control) => control.contains(target));
  return at < 0 ? [] : [...all.slice(at), ...all.slice(0, at).reverse()];
};

/**
 * For an area where buttons go, or can't be pressed, while what they do is on
 * its way. Who pressed one goes on there or at the nearest one that is left,
 * instead of at the top of the page.
 */
export const KeepPlace = Mount.make("KeepPlace", {}, (area: HTMLElement) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      let nearest: ReadonlyArray<HTMLElement> = [];
      /** It leads back to what opened it, once it's closed. */
      let dialog: Element | null = null;
      let inDialog: ReadonlyArray<HTMLElement> = [];

      const remember = ({ target }: Event) => {
        if (!(target instanceof Element)) return;
        dialog = target.closest(DIALOG);
        inDialog = dialog ? nearestTo(target, dialog) : [];
        if (!dialog) nearest = nearestTo(target, area);
      };

      const goOn = () => {
        if (document.activeElement !== document.body) return;
        if (dialog?.isConnected && inDialog.length === 0) return;
        for (const control of [...inDialog, ...nearest]) {
          if (!control.isConnected) continue;
          // Once it can be pressed again.
          if (control.matches(":disabled")) return;
          control.focus({ preventScroll: true });
          // What is folded away doesn't take it.
          if (document.activeElement === control) return;
        }
      };

      const changes = new MutationObserver(goOn);
      changes.observe(area, {
        attributeFilter: ["disabled"],
        childList: true,
        subtree: true,
      });
      document.addEventListener("focusin", remember);
      document.addEventListener("click", remember, { capture: true });
      return () => {
        changes.disconnect();
        document.removeEventListener("focusin", remember);
        document.removeEventListener("click", remember, { capture: true });
      };
    }),
    (stop) => Effect.sync(stop),
  ).pipe(Effect.as(Component.noop)),
);
