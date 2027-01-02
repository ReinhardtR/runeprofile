import { Effect } from "effect";
import { Component, Mount } from "effect/ui";

const CONTROLS = ":is(a[href], button, summary)";

/**
 * For an area where buttons go, or can't be pressed, while what they do is on
 * its way. Who pressed one goes on there or at the nearest one that is left,
 * instead of at the top of the page.
 */
export const KeepPlace = Mount.make("KeepPlace", {}, (area: HTMLElement) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      let nearest: ReadonlyArray<HTMLElement> = [];

      const remember = ({ target }: Event) => {
        if (!(target instanceof Element)) return;
        // A dialog leads back to what opened it.
        if (target.closest("[role=dialog], [role=alertdialog]")) return;
        const control = target.closest<HTMLElement>(CONTROLS);
        const all = [...area.querySelectorAll<HTMLElement>(CONTROLS)];
        const at = control ? all.indexOf(control) : -1;
        nearest =
          at < 0 ? [] : [...all.slice(at), ...all.slice(0, at).reverse()];
      };

      const goOn = () => {
        if (document.activeElement !== document.body) return;
        for (const control of nearest) {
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
