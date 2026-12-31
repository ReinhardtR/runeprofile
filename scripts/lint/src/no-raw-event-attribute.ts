import { defineRule } from "@oxlint/plugins";

import { methodCall, nameOfProperty, textOf, upstream } from "./effect-ui.ts";

export const noRawEventAttribute = defineRule({
  meta: {
    type: "problem",
    docs: upstream(1134),
    messages: {
      raw: '`{{name}}` as an attribute runs outside of Effect UI: no message, nothing in the log, and tests never see it. Use `.on("{{event}}", Message.…())`.',
    },
  },
  create: ({ report }) => {
    const check = (node: Parameters<typeof textOf>[0], name = textOf(node)) => {
      if (!node || !name || !/^on[a-z]/i.test(name)) return;
      const data = { name, event: name.slice(2).toLowerCase() };
      report({ node, messageId: "raw", data });
    };
    return {
      CallExpression: (node) => {
        const call = methodCall(node);
        const [first] = call?.args ?? [];
        if (call?.name === "attr" || call?.name === "prop") check(first);
        if (call?.name !== "attrs" && call?.name !== "props") return;
        if (first?.type !== "ObjectExpression") return;
        for (const property of first.properties) {
          if (property.type !== "Property") continue;
          check(property.key, nameOfProperty(property));
        }
      },
    };
  },
});
