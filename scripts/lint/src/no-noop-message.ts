import { defineRule } from "@oxlint/plugins";

import { methodCall, nameOfProperty, upstream } from "./effect-ui.ts";

const NOOP = /^(noop|nooperation|ignored?|donothing)$/i;

export const noNoopMessage = defineRule({
  meta: {
    type: "suggestion",
    docs: upstream(1143),
    messages: {
      noop: "`{{name}}` tells nothing. Remove it: leave `success` out of the `Command.Service`, use `.pipe(Command.asNoop)`, or return `Component.noop` from the mount.",
    },
  },
  create: ({ report }) => ({
    CallExpression: (node) => {
      const call = methodCall(node);
      const [cases] = call?.args ?? [];
      if (call?.name !== "TaggedEnum" || cases?.type !== "ObjectExpression") {
        return;
      }
      for (const property of cases.properties) {
        if (property.type !== "Property") continue;
        const name = nameOfProperty(property);
        if (!name || !NOOP.test(name)) continue;
        report({ node: property.key, messageId: "noop", data: { name } });
      }
    },
  }),
});
