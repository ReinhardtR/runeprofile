import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import { methodCall, valueOf, variableOf, viewCall } from "./effect-ui.ts";

export const noWholeSearchKey = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "A key says what a part is, not everything in the address.",
    },
    messages: {
      search:
        "This key changes with anything in the address, also with what this part doesn't use, and then the part is made anew: open lists close and it loads again. Name what it is about, such as `search.view`.",
    },
  },
  create: ({ sourceCode, report }) => {
    /** `search` or `props.search`, but not `search.view`. */
    const isWhole = (node: ESTree.Node | null | undefined): boolean => {
      switch (node?.type) {
        case "Identifier": {
          if (node.name === "search") return true;
          const init = initOf(node);
          return init ? isWhole(init) : false;
        }
        case "MemberExpression":
          return (
            !node.computed &&
            node.property.type === "Identifier" &&
            node.property.name === "search"
          );
        case "TemplateLiteral":
          return node.expressions.some(isWhole);
        case "BinaryExpression":
        case "LogicalExpression":
          return isWhole(node.left) || isWhole(node.right);
        case "ArrayExpression":
          return node.elements.some(isWhole);
        case "ObjectExpression":
          return node.properties.some(isWhole);
        case "SpreadElement":
          return isWhole(node.argument);
        case "CallExpression": {
          const call = methodCall(node);
          if (!call) return false;
          const isText = /^(join|toString|map|filter|flat|sort)$/;
          if (isText.test(call.name) && isWhole(call.object)) return true;
          const from =
            call.object.type === "Identifier" ? call.object.name : "";
          return (
            (/^(values|entries|stringify)$/.test(call.name) &&
              /^(Object|JSON|Struct|Record)$/.test(from) &&
              call.args.some(isWhole)) ||
            (call.name === "print" && from.endsWith("Route"))
          );
        }
        default:
          return false;
      }
    };

    const initOf = (node: ESTree.Node) => {
      const definition = variableOf(sourceCode, node)?.defs[0]?.node;
      return definition?.type === "VariableDeclarator" &&
        definition.id.type === "Identifier"
        ? definition.init
        : undefined;
    };

    const check = (key: ESTree.Node | null | undefined) => {
      if (key && isWhole(key)) report({ node: key, messageId: "search" });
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
