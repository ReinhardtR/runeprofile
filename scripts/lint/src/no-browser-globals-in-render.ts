import type { ESTree, Reference } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import {
  chainOf,
  isFunction,
  methodCall,
  nameOfProperty,
  upstream,
} from "./effect-ui.ts";

const GLOBALS = new Set(
  (
    "window self document navigator location history localStorage sessionStorage indexedDB screen visualViewport " +
    "innerWidth innerHeight outerWidth outerHeight scrollX scrollY devicePixelRatio matchMedia getComputedStyle " +
    "getSelection requestAnimationFrame cancelAnimationFrame requestIdleCallback cancelIdleCallback alert confirm " +
    "prompt open customElements IntersectionObserver ResizeObserver MutationObserver"
  ).split(" "),
);

/** What the server runs too, of a component. */
const RENDERS = new Set(
  "init update view parts subscriptions head args value".split(" "),
);

/** What they get runs later, in the browser. */
const LATER =
  /^(Effect|Stream|Layer|Subscription|Mount|Command|BrowserHost|Html(Command|Mount|Subscription|Hydrate))$/;

export const noBrowserGlobalsInRender = defineRule({
  meta: {
    type: "problem",
    docs: upstream(1129),
    messages: {
      render:
        "`{{name}}` is only there in a browser, and `{{where}}` runs on the server and in tests too. Read it in a Command, a mount or a Subscription, and send what you find as a message.",
    },
  },
  create: ({ sourceCode, report }) => {
    /** Where it runs, if that is while a page is drawn. */
    const renderOf = (node: ESTree.Node): string | undefined => {
      let inner = node;
      let isInFunction = false;
      for (let at = node.parent; at; inner = at, at = at.parent) {
        if (at.type === "CallExpression" && inner !== at.callee) {
          const first = chainOf(at).at(-1)?.object;
          if (first?.type === "Identifier" && LATER.test(first.name)) {
            return undefined;
          }
        }
        const name = at.type === "Property" ? nameOfProperty(at) : undefined;
        if (isRender(name, at)) return name;
        if (isFunction(at)) {
          const [h] = at.params;
          if (h?.type === "Identifier" && h.name === "h") return "a view";
          if (!isPartOfOther(at)) return undefined;
          isInFunction = true;
        }
      }
      return isInFunction || isTested(node) ? undefined : "the file itself";
    };

    const check = ({ identifier }: Reference) => {
      const { name, parent } = identifier;
      const member =
        name === "globalThis" &&
        parent.type === "MemberExpression" &&
        parent.property.type === "Identifier"
          ? parent.property.name
          : name;
      if (!GLOBALS.has(member)) return;
      if (parent.type === "UnaryExpression") return;
      const where = renderOf(identifier);
      if (!where) return;
      const data = { name: member, where };
      report({ node: identifier, messageId: "render", data });
    };

    return {
      Program: () => {
        const { globalScope } = sourceCode.scopeManager;
        globalScope?.through.forEach(check);
        globalScope?.variables
          .filter(({ defs }) => defs.length === 0)
          .forEach(({ references }) => references.forEach(check));
      },
    };
  },
});

/** An argument or a property, and not a function with a name of its own. */
const isPartOfOther = ({ parent }: ESTree.Node) =>
  parent?.type === "CallExpression" || parent?.type === "Property";

/** `view` in `….make({ view })`, `args` and `value` in `Html.component({ … })`. */
const isRender = (name: string | undefined, property: ESTree.Node) => {
  if (name === undefined || !RENDERS.has(name)) return false;
  for (let at = property.parent; at; at = at.parent) {
    if (isFunction(at)) return false;
    const call = methodCall(at);
    if (call) {
      return ["make", "component", "define", "headless"].includes(call.name);
    }
  }
  return false;
};

/** `typeof navigator !== "undefined" && navigator.share` */
const isTested = (node: ESTree.Node) => {
  for (let at: ESTree.Node | null = node; at; at = at.parent) {
    if (at.type !== "LogicalExpression" && at.type !== "ConditionalExpression")
      continue;
    const test = at.type === "LogicalExpression" ? at.left : at.test;
    if (
      test.type === "BinaryExpression" &&
      test.left.type === "UnaryExpression" &&
      test.left.operator === "typeof"
    ) {
      return true;
    }
  }
  return false;
};
