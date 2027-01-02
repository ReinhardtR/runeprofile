import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import { methodCall, upstream } from "./effect-ui.ts";

const DEFINITION =
  /^(Html\.component|Component\.(define|lazy|withElements)|Command\.(make|Service)|Mount\.(make|makeStream)|Feature\.Service)$/;

export const noModuleLevelMutableState = defineRule({
  meta: {
    type: "problem",
    docs: upstream(1141),
    messages: {
      state:
        "`{{name}}` lives outside every component: all of them share it, on the server all visitors do, and tests see what the one before left. Keep it in a Model, in what the mount or Command acquires, or in a service with a Layer.",
    },
  },
  create: ({ report }) => {
    const found: Array<ESTree.VariableDeclaration> = [];
    let hasDefinition = false;
    return {
      before: () => {
        found.length = 0;
        hasDefinition = false;
      },
      VariableDeclaration: (node) => {
        const isTop =
          node.parent.type === "Program" ||
          node.parent.type === "ExportNamedDeclaration";
        if (isTop && !node.declare && /^(let|var)$/.test(node.kind)) {
          found.push(node);
        }
      },
      CallExpression: (node) => {
        const call = methodCall(node);
        if (
          call?.object.type === "Identifier" &&
          DEFINITION.test(`${call.object.name}.${call.name}`)
        ) {
          hasDefinition = true;
        }
      },
      "Program:exit": () => {
        if (!hasDefinition) return;
        for (const node of found) {
          const id = node.declarations[0]?.id;
          const name = id?.type === "Identifier" ? id.name : "This";
          report({ node, messageId: "state", data: { name } });
        }
      },
    };
  },
});
