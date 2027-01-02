import { Locator } from "effect/ui/testing";

/**
 * What hears that the mouse leaves an element: that one, or something around
 * it. `play.fire` only tries the element itself, as this event doesn't bubble.
 */
export const leaving = (element: Locator.Locator) =>
  Locator.make(`what hears the mouse leave ${element.description}`, (root) => {
    const left = new Set<Locator.Node>(element.all(root));
    return Locator.elements(root).filter(
      (node) =>
        Object.hasOwn(Object(Reflect.get(node, "handlers")), "pointerleave") &&
        Locator.elements(node).some((inside) => left.has(inside)),
    );
  });
