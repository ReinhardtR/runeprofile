import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import {
  isFixed,
  isFunction,
  listOf,
  methodCall,
  upstream,
  valueOf,
  variableOf,
  viewCall,
} from "./effect-ui.ts";

export const noIndexKey = defineRule({
  meta: {
    type: "problem",
    docs: upstream(1135),
    messages: {
      index:
        "This key is made from the place in the list, `{{name}}`, so when the list changes another item takes over its state. Use something of the item itself, such as `item.id`, or leave the key out when a row is only text.",
    },
  },
  create: ({ sourceCode, report }) => {
    /** The index a key is made of, but not in `ids[index]`, which is an id. */
    const indexIn = (node: ESTree.Node): string | undefined => {
      switch (node.type) {
        case "TemplateLiteral":
          return node.expressions.map(indexIn).find((found) => found);
        case "BinaryExpression":
          return indexIn(node.left) ?? indexIn(node.right);
        case "LogicalExpression":
          return indexIn(node.left) ?? indexIn(node.right);
        case "CallExpression": {
          const { callee } = node;
          if (callee.type === "Identifier" && callee.name === "String") {
            return node.arguments.map(indexIn).find((found) => found);
          }
          const call = methodCall(node);
          return call?.name === "toString" ? indexIn(call.object) : undefined;
        }
        case "Identifier": {
          const definition = variableOf(sourceCode, node)?.defs[0]?.node;
          if (
            definition?.type === "VariableDeclarator" &&
            definition.id.type === "Identifier" &&
            definition.init
          ) {
            return indexIn(definition.init);
          }
          return definition &&
            isFunction(definition) &&
            isIndexOf(definition, node.name)
            ? node.name
            : undefined;
        }
        default:
          return undefined;
      }
    };

    const isIndexOf = (fn: Parameters<typeof listOf>[0], name: string) => {
      const list = listOf(fn);
      const index = fn.params[1];
      return (
        list !== undefined &&
        !list.isByPlace &&
        !isFixed(sourceCode, list.items) &&
        index?.type === "Identifier" &&
        index.name === name
      );
    };

    const check = (key: ESTree.Node | null | undefined) => {
      const name = key && indexIn(key);
      if (name) report({ node: key, messageId: "index", data: { name } });
    };

    return {
      CallExpression: (node) => {
        const call = methodCall(node);
        if (call?.name === "key") check(call.args[0]);
        check(valueOf(viewCall(node)?.options, "key"));
      },
    };
  },
});
