import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import {
  type MethodCall,
  chainOf,
  nameOfProperty,
  textOf,
  upstream,
  valueOf,
  viewCall,
} from "./effect-ui.ts";

const DISABLED = ["disabled", "aria-disabled", "data-disabled"];
const TRIGGER = [
  "type",
  "aria-haspopup",
  "aria-expanded",
  "aria-controls",
  "data-popup-open",
];

/** What each writes itself, in effect 4.2.3. */
const OWNED: Record<string, ReadonlyArray<string>> = {
  Button: ["type", ...DISABLED],
  Toggle: ["type", "aria-pressed", "data-pressed", ...DISABLED],
  Input: ["value", ...DISABLED],
  Separator: ["aria-orientation", "data-orientation"],
  DialogTrigger: TRIGGER,
  PopoverTrigger: [...TRIGGER, ...DISABLED],
  // Keeps the caller's `aria-controls` next to its own.
  MenuTrigger: [
    ...TRIGGER.filter((name) => name !== "aria-controls"),
    ...DISABLED,
  ],
};

const settersOf = ({ name, args }: MethodCall) => {
  const [first] = args;
  if (name === "disabled" || name === "value") return [name];
  if (name === "attr") return [textOf(first)?.toLowerCase()];
  if (name === "attrs" && first?.type === "ObjectExpression") {
    return first.properties.map((property) =>
      property.type === "Property"
        ? nameOfProperty(property)?.toLowerCase()
        : undefined,
    );
  }
  return [];
};

export const noOverriddenKitAttributes = defineRule({
  meta: {
    type: "problem",
    docs: upstream(1131),
    messages: {
      owned:
        '`{{kit}}` writes `{{attribute}}` itself, after yours, so this does nothing. Pass it in `props`, such as `{{kit}}(h, { props: { type: "submit" } })`, or leave it out.',
    },
  },
  create: ({ report }) => {
    const kit = new Set<string>();
    const check = (name: string, chain: ReadonlyArray<MethodCall>) => {
      for (const call of chain) {
        for (const attribute of settersOf(call)) {
          if (!attribute || !OWNED[name]?.includes(attribute)) continue;
          const data = { kit: name, attribute };
          report({ node: call.property, messageId: "owned", data });
        }
      }
    };
    const isKit = (name: string) => kit.has(name) && name in OWNED;

    return {
      before: () => kit.clear(),
      ImportDeclaration: ({ source, specifiers }) => {
        if (!source.value.startsWith("effect/ui/kit")) return;
        for (const { local } of specifiers) kit.add(local.name);
      },
      CallExpression: (node) => {
        const call = viewCall(node);
        if (!call || !isKit(call.name)) return;
        check(call.name, chainOf(valueOf(call.options, "element")));
        check(call.name, chainOf(outermost(node)));
      },
    };
  },
});

/** `Button(h).class("x")` around `Button(h)`. */
const outermost = (node: ESTree.Node): ESTree.Node =>
  node.parent?.type === "MemberExpression" &&
  node.parent.object === node &&
  node.parent.parent?.type === "CallExpression"
    ? outermost(node.parent.parent)
    : node;
