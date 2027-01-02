import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import { methodCall, upstream } from "./effect-ui.ts";

const isExpect = (node: ESTree.Node) => methodCall(node)?.name === "expect";

/** `play.expect(x)`, and `play.expect(x).toExist` that isn't called. */
const checksNothing = (node: ESTree.Node): boolean => {
  if (node.type === "UnaryExpression") return checksNothing(node.argument);
  if (node.type === "YieldExpression") {
    return node.argument !== null && checksNothing(node.argument);
  }
  return (
    isExpect(node) ||
    (node.type === "MemberExpression" && isExpect(node.object))
  );
};

export const noDanglingExpect = defineRule({
  meta: {
    type: "problem",
    docs: upstream(1133),
    messages: {
      dangling:
        "This `expect(…)` checks nothing, so the test passes whatever happens. End it with what you expect, such as `.toExist()`.",
    },
  },
  create: ({ report }) => ({
    ExpressionStatement: ({ expression }) => {
      if (checksNothing(expression)) {
        report({ node: expression, messageId: "dangling" });
      }
    },
    ArrowFunctionExpression: ({ body, parent }) => {
      if (methodCall(parent)?.name === "forEach" && checksNothing(body)) {
        report({ node: body, messageId: "dangling" });
      }
    },
  }),
});
