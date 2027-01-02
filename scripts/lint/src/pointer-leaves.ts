import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import { methodCall, nameOfProperty, textOf } from "./effect-ui.ts";

const LEAVES: Record<string, string> = {
  pointerenter: "pointerleave",
  pointerover: "pointerout",
  mouseenter: "mouseleave",
  mouseover: "mouseout",
};

/** The messages in `Message.Entered()` or `({ x }) => x ? Message.Moved({ x }) : …`. */
const messagesIn = (text: string) =>
  [...text.matchAll(/\.([A-Z]\w*)\(/g)].map(([, name]) => name);

export const pointerLeaves = defineRule({
  meta: {
    type: "problem",
    messages: {
      stays:
        '`{{enter}}` changes the Model and nothing listens to `{{leave}}`, so it stays that way when the pointer is gone. Add `.on("{{leave}}", …)` to the element around it.',
    },
  },
  create: ({ sourceCode, report }) => {
    const enters: Array<{
      readonly node: ESTree.Node;
      readonly event: string;
      readonly messages: ReadonlyArray<string | undefined>;
    }> = [];
    const heard = new Set<string>();
    /** Handlers in `update` that only run or send something. */
    const harmless = new Set<string>();

    return {
      before: () => {
        enters.length = 0;
        heard.clear();
        harmless.clear();
      },
      CallExpression: (node) => {
        const call = methodCall(node);
        const event = textOf(call?.args[0]);
        const handler = call?.args[1];
        if (call?.name !== "on" || !event || !handler) return;
        heard.add(event);
        if (event in LEAVES) {
          const messages = messagesIn(sourceCode.getText(handler));
          enters.push({ node: call.property, event, messages });
        }
      },
      Property: (node) => {
        const name = nameOfProperty(node);
        const handler = node.value;
        if (!name || handler.type !== "ArrowFunctionExpression") return;
        if (handler.params[0]?.type !== "Identifier") return;
        if (handler.params[0].name !== "$") return;
        const body = sourceCode.getText(handler.body);
        if (
          /^\$\.(run|send|emit)\(/.test(body) &&
          !/evolve|\.set\(/.test(body)
        ) {
          harmless.add(name);
        }
      },
      "Program:exit": () => {
        for (const { node, event, messages } of enters) {
          const leave = LEAVES[event];
          if (leave === undefined || heard.has(leave)) continue;
          if (
            messages.length > 0 &&
            messages.every((name) => name !== undefined && harmless.has(name))
          ) {
            continue;
          }
          const data = { enter: event, leave };
          report({ node, messageId: "stays", data });
        }
      },
    };
  },
});
