import { defineRule } from "@oxlint/plugins";

import { textOf, upstream, valueOf } from "./effect-ui.ts";

export const preferMessageConstructor = defineRule({
  meta: {
    type: "suggestion",
    docs: upstream(1145),
    messages: {
      literal:
        "Make this with its constructor, `Message.{{name}}(…)`: then looking for who sends it finds this place too. Give the `UiSchema.TaggedEnum` a name if it has none.",
    },
  },
  create: ({ report }) => ({
    ObjectExpression: (node) => {
      const name = textOf(valueOf(node, "_tag"));
      if (name) report({ node, messageId: "literal", data: { name } });
    },
  }),
});
