import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import {
  functionAround,
  isFunction,
  methodCall,
  upstream,
  viewCall,
} from "./effect-ui.ts";

type Fn = NonNullable<ReturnType<typeof functionAround>>;

const DEFINES = new Set(
  (
    "Html.component Html.define Component.define Component.lazy Component.headless Mount.make Mount.makeStream " +
    "Command.make Command.Service Query.Service Query.InfiniteService Query.StreamService Feature.Service"
  ).split(" "),
);

export const definitionsAtModuleLevel = defineRule({
  meta: {
    type: "problem",
    docs: upstream(1127),
    messages: {
      definition:
        "`{{name}}` runs again each time this function does, and what it makes is new each time: a component starts over and loses its state, a mount keeps the values of the first time. Make it once, outside any function, and pass what changes as props or `args`.",
    },
  },
  create: ({ sourceCode, report }) => {
    /** Runs once: in the file itself, or in a function that only the file calls. */
    const isOnce = (
      node: ESTree.Node,
      seen: ReadonlyArray<Fn> = [],
    ): boolean => {
      const fn = functionAround(node);
      if (!fn) return !isInLoop(node);
      return !seen.includes(fn) && isFactory(fn, [...seen, fn]);
    };

    const isFactory = (fn: Fn, seen: ReadonlyArray<Fn>) => {
      const [h] = fn.params;
      if (h?.type === "Identifier" && h.name === "h") return false;
      const named = fn.type === "FunctionDeclaration" ? fn : fn.parent;
      if (named?.type !== "VariableDeclarator" && named !== fn) return false;
      if (functionAround(named)) return false;
      const [variable] = sourceCode.getDeclaredVariables(named);
      return (
        variable?.references.every(({ identifier }) => {
          const { parent } = identifier;
          if (parent.type === "Property") return false;
          return (
            parent.type !== "CallExpression" ||
            parent.callee !== identifier ||
            isOnce(parent, seen)
          );
        }) ?? false
      );
    };

    const check = (node: ESTree.CallExpression, name: string) => {
      if (isOnce(node)) return;
      report({ node: node.callee, messageId: "definition", data: { name } });
    };

    return {
      CallExpression: (node) => {
        const call = methodCall(node);
        if (call?.object.type === "Identifier") {
          const name = `${call.object.name}.${call.name}`;
          if (DEFINES.has(name)) return check(node, name);
        }
        const made = madeHere(node);
        if (made) check(made, sourceCode.getText(made.callee));
      },
    };

    /** `wrap(Card)` of `const Late = wrap(Card)` and `Late(h, …)`, or of `wrap(Card)(h, …)`. */
    function madeHere(node: ESTree.CallExpression) {
      const [h] = node.arguments;
      if (h?.type !== "Identifier" || h.name !== "h") return undefined;
      if (isWrapper(node.callee)) return node.callee;
      if (!viewCall(node)) return undefined;
      const variable = sourceCode
        .getScope(node)
        .references.find(
          ({ identifier }) => identifier === node.callee,
        )?.resolved;
      const definition = variable?.defs[0]?.node;
      return definition?.type === "VariableDeclarator" &&
        functionAround(definition) &&
        isWrapper(definition.init)
        ? definition.init
        : undefined;
    }
  },
});

/** A call that gets a component, so it isn't one that looks something up. */
const isWrapper = (
  node: ESTree.Node | null | undefined,
): node is ESTree.CallExpression =>
  node?.type === "CallExpression" &&
  node.arguments.some(
    (argument) =>
      argument.type === "Identifier" &&
      /^[A-Z][A-Za-z]*[a-z]/.test(argument.name),
  );

const isInLoop = (node: ESTree.Node) => {
  for (let at = node.parent; at; at = at.parent) {
    if (/^(For|While|DoWhile)/.test(at.type)) return true;
    if (isFunction(at)) return false;
  }
  return false;
};
