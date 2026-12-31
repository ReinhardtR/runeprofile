import { defineRule } from "@oxlint/plugins";

import { chainOf, upstream } from "./effect-ui.ts";

export const noDuplicateMount = defineRule({
  meta: {
    type: "problem",
    docs: upstream(1126),
    messages: {
      second:
        "This element has a mount already, and a second `onMount` throws when it is drawn. Do both in one mount.",
    },
  },
  create: ({ report }) => ({
    CallExpression: (node) => {
      const [last, ...before] = chainOf(node);
      if (
        last?.name === "onMount" &&
        before.some(({ name }) => name === "onMount")
      ) {
        report({ node: last.property, messageId: "second" });
      }
    },
  }),
});
