import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import {
  childCall,
  functionAround,
  isFunction,
  listOf,
  valueOf,
  variableOf,
} from "./effect-ui.ts";

/**
 * Elements only need another key than their siblings. Components need another
 * one than any of the same component in the whole view.
 */
export const nestedListKey = defineRule({
  meta: {
    type: "problem",
    messages: {
      nested:
        "`{{name}}` is drawn in a list inside another list, and its key only names the inner item. The page fails when that item is in two of the outer ones. Put the outer item in the key too, such as `key: `${group.id} ${item.id}``.",
    },
  },
  create: ({ sourceCode, report }) => {
    const listsAround = (node: ESTree.Node) => {
      const found = [];
      for (let fn = functionAround(node); fn; fn = functionAround(fn)) {
        if (!listOf(fn)) break;
        found.push(fn);
      }
      return found;
    };

    /** The functions whose arguments end up in a value. */
    const sourcesOf = (
      node: ESTree.Node,
      seen = new Set<ESTree.Node>(),
    ): Set<ESTree.Node> => {
      if (seen.has(node)) return seen;
      if (node.type === "Identifier") {
        const definition = variableOf(sourceCode, node)?.defs[0]?.node;
        if (!definition || seen.has(definition)) return seen;
        seen.add(definition);
        if (definition.type === "VariableDeclarator" && definition.init) {
          return sourcesOf(definition.init, seen);
        }
        return seen;
      }
      if (isFunction(node)) return seen;
      for (const child of childrenOf(node)) sourcesOf(child, seen);
      return seen;
    };

    const childrenOf = (node: ESTree.Node): ReadonlyArray<ESTree.Node> => {
      switch (node.type) {
        case "TemplateLiteral":
          return node.expressions;
        case "BinaryExpression":
        case "LogicalExpression":
          return [node.left, node.right];
        case "MemberExpression":
          return node.computed ? [node.object, node.property] : [node.object];
        case "CallExpression":
          return [node.callee, ...node.arguments];
        case "ArrayExpression":
          return node.elements.filter((element) => element !== null);
        default:
          return [];
      }
    };

    return {
      CallExpression: (node) => {
        const child = childCall(node);
        const key = child && valueOf(child.options, "key");
        if (!child || !key) return;
        const [, ...outer] = listsAround(node);
        const sources = sourcesOf(key);
        if (outer.some((fn) => !sources.has(fn))) {
          report({
            node: key,
            messageId: "nested",
            data: { name: child.name },
          });
        }
      },
    };
  },
});
