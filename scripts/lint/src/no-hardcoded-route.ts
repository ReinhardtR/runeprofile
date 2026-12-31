import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import {
  methodCall,
  nameOfProperty,
  textOf,
  upstream,
  viewCall,
} from "./effect-ui.ts";

/** `/clan/x`, but not a file, the API or another site. */
const isRoute = (path: string) =>
  /^\/(?!\/|api\/)/.test(path) && !/\.\w+$/.test(path);

/** What is known of it: `/clan/` of `/clan/${name}`. */
const startOf = (node: ESTree.Node | null | undefined) =>
  node?.type === "TemplateLiteral" ? node.quasis[0]?.value.raw : textOf(node);

export const noHardcodedRoute = defineRule({
  meta: {
    type: "suggestion",
    docs: upstream(1154),
    messages: {
      route:
        "Print this path with its route, `AppRoute.….href(…)`: then it follows when the route changes, and names in it are encoded.",
    },
  },
  create: ({ report }) => {
    const check = (node: ESTree.Node | null | undefined) => {
      const start = startOf(node);
      if (node && start !== undefined && isRoute(start)) {
        report({ node, messageId: "route" });
      }
    };
    return {
      Property: (node) => {
        if (nameOfProperty(node) === "href") check(node.value);
      },
      CallExpression: (node) => {
        const call = methodCall(node);
        if (call?.name === "attr" && textOf(call.args[0]) === "href") {
          check(call.args[1]);
        }
        if (call?.name === "navigate" || call?.name === "intent") {
          check(call.args[0]);
        }
        // `TextLink(h, "/info/guide")`
        check(viewCall(node)?.options);
      },
    };
  },
});
