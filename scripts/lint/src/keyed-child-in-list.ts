import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

import {
  type MethodCall,
  chainOf,
  childCall,
  functionAround,
  hasSpread,
  isFixed,
  listOf,
  propertyOf,
  upstream,
  valueOf,
} from "./effect-ui.ts";

/** Drawn as part of their caller, so nothing has to tell them apart. */
const KIT_ELEMENTS = /^(Button|Toggle|Input|Separator|\w+Trigger)$/;
const STATEFUL = new Set(["input", "textarea", "select", "details", "dialog"]);

/** Whether `h.li.key(id)…`, or `menu.item({ element: h.li.key(id) })…`. */
const hasKey = (node: ESTree.Node | null | undefined): boolean => {
  const chain = chainOf(node);
  const first = chain.at(-1);
  return (
    chain.some(({ name }) => name === "key") ||
    (first !== undefined &&
      !isH(first.object) &&
      first.args.some((arg) => hasKey(valueOf(arg, "element") ?? arg)))
  );
};

const isH = (node: ESTree.Node): boolean =>
  node.type === "MemberExpression"
    ? isH(node.object)
    : node.type === "Identifier" && node.name === "h";

export const keyedChildInList = defineRule({
  meta: {
    type: "problem",
    docs: upstream(1125),
    messages: {
      child:
        "`{{name}}` is drawn more than once in this view without a `key`, and the page fails as soon as there are two. Pass something no other one has, such as `key: item.id`.",
      row: "This row keeps something in its element (a mount, a ref or a field) and has no `.key(…)`, so that goes to another item when the list changes. Add `.key(item.id)`.",
    },
  },
  create: ({ sourceCode, report }) => {
    /** The calls of a function of this file, such as `Row(h, row)`. */
    const callsOf = (fn: ESTree.Node) => {
      const { parent } = fn;
      if (parent?.type !== "VariableDeclarator") return [];
      return sourceCode
        .getDeclaredVariables(parent)
        .flatMap(({ references }) => references)
        .map(({ identifier }) => identifier.parent)
        .filter((call) => call.type === "CallExpression");
    };

    const isRepeated = (
      node: ESTree.Node,
      others: ReadonlyArray<ESTree.Node>,
      seen: ReadonlyArray<ESTree.Node> = [],
    ): boolean => {
      const fn = functionAround(node);
      if (!fn || seen.includes(fn)) return false;
      if (listOf(fn) || others.some((other) => areTogether(node, other))) {
        return true;
      }
      const calls = callsOf(fn);
      return calls.some((call) => isRepeated(call, calls, [...seen, fn]));
    };

    const rowAround = (node: ESTree.Node) => {
      const fn = functionAround(node);
      const list = fn && listOf(fn);
      return fn && list && !isFixed(sourceCode, list.items) ? fn : undefined;
    };

    const checkRow = (node: ESTree.Node) => {
      const fn = rowAround(node);
      if (!fn) return;
      for (let at: ESTree.Node | null = node; at && at !== fn; at = at.parent) {
        if (hasKey(at)) return;
      }
      report({ node, messageId: "row" });
    };

    const isStateful = ({ name, object }: MethodCall) =>
      (name === "onMount" || name === "ref") && isH(rootOf(object));

    const unkeyed = new Map<string, Array<ESTree.Node>>();

    return {
      before: () => unkeyed.clear(),
      CallExpression: (node) => {
        const child = childCall(node);
        if (
          child &&
          !KIT_ELEMENTS.test(child.name) &&
          !hasSpread(child.options) &&
          !propertyOf(child.options, "key")
        ) {
          const others = unkeyed.get(child.name) ?? [];
          unkeyed.set(child.name, [...others, node]);
        }
        const [call] = chainOf(node);
        if (call && isStateful(call)) checkRow(node);
      },
      MemberExpression: (node) => {
        if (
          node.object.type === "Identifier" &&
          node.object.name === "h" &&
          node.property.type === "Identifier" &&
          STATEFUL.has(node.property.name)
        ) {
          checkRow(node);
        }
      },
      "Program:exit": () => {
        for (const [name, nodes] of unkeyed) {
          for (const node of nodes) {
            if (isRepeated(node, nodes)) {
              report({ node, messageId: "child", data: { name } });
            }
          }
        }
      },
    };
  },
});

/** Both drawn at once: next to each other, and not one or the other. */
const areTogether = (one: ESTree.Node, other: ESTree.Node) => {
  if (one === other || functionAround(one) !== functionAround(other)) {
    return false;
  }
  const around = new Set<ESTree.Node>();
  for (let at = one.parent; at; at = at.parent) around.add(at);
  let shared = other.parent;
  while (shared && !around.has(shared)) shared = shared.parent;
  return (
    shared?.type === "CallExpression" || shared?.type === "ArrayExpression"
  );
};

const rootOf = (node: ESTree.Node): ESTree.Node =>
  chainOf(node).at(-1)?.object ?? node;
