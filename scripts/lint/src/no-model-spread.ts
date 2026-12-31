import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import { isFunction, methodCall, upstream } from "./effect-ui.ts";

const isModel = (node: ESTree.Node) =>
  node.type === "MemberExpression" &&
  node.object.type === "Identifier" &&
  node.object.name === "$" &&
  node.property.type === "Identifier" &&
  node.property.name === "model";

/** What `update` answers with, or gives to `$.set`. */
const isNextModel = (node: ESTree.Node): boolean => {
  const { parent } = node;
  if (!parent) return false;
  if (parent.type === "ConditionalExpression") return isNextModel(parent);
  return (
    parent.type === "ReturnStatement" ||
    (isFunction(parent) && parent.body === node) ||
    methodCall(parent)?.name === "set"
  );
};

export const noModelSpread = defineRule({
  meta: {
    type: "suggestion",
    docs: upstream(1152),
    messages: {
      spread:
        "Change the Model with `$.evolve({ … })`: it refuses a field that doesn't exist, and keeps the same Model when nothing changes.",
    },
  },
  create: ({ report }) => ({
    ObjectExpression: (node) => {
      const spreads = node.properties.some(
        (property) =>
          property.type === "SpreadElement" && isModel(property.argument),
      );
      if (spreads && isNextModel(node)) {
        report({ node, messageId: "spread" });
      }
    },
  }),
});
