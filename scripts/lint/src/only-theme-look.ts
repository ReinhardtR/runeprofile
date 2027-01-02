import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

const LOOSE = [
  /^rounded(-[a-z]{1,2})?(-(xs|sm|md|lg|\d?xl))?$/,
  /^shadow(-(\d?xs|sm|md|lg|\d?xl))?$/,
  /^text-(lg|\d?xl)$/,
  // `bg-white/5`, `text-red-500`
  /^(bg|text|border|divide|outline|ring|fill|stroke|from|via|to)(-[a-z])?-(white|black|[a-z]+-\d{2,3})(\/.+)?$/,
  // `text-[17px]`, but not a value made of the theme's own.
  /^(rounded|shadow|drop-shadow|text)(-[a-z]+)*-\[(?!.*var\(--)/,
  /\[.*(#[\da-f]{3,8}\b|(rgba?|hsla?|oklch)\()/i,
];

/** `md:hover:text-sm` is `text-sm`. */
const withoutVariants = (name: string) =>
  name.replace(/^([\w@/-]*(\[[^\]]*\])?[\w@/-]*:)+/, "");

/** Tailwind draws nothing for a name that isn't in the theme, and says so nowhere. */
export const onlyThemeLook = defineRule({
  meta: {
    type: "suggestion",
    docs: {},
    messages: {
      loose:
        "`{{name}}` isn't in packages/ui/src/theme.css. Take the color, corner, shadow or text size from there.",
    },
  },
  create: ({ report }) => {
    const check = (node: ESTree.Node, text: string) => {
      for (const name of text.split(/\s+/)) {
        const bare = withoutVariants(name);
        if (LOOSE.some((loose) => loose.test(bare))) {
          report({ node, messageId: "loose", data: { name } });
        }
      }
    };
    return {
      Literal: (node) => {
        if (typeof node.value === "string") check(node, node.value);
      },
      TemplateElement: (node) => check(node, node.value.raw),
    };
  },
});
