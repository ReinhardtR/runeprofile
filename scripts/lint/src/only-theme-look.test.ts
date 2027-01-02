import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { onlyThemeLook } from "./only-theme-look.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const loose = (name: string) => ({ messageId: "loose", data: { name } });

new RuleTester().run("only-theme-look", onlyThemeLook, {
  valid: [
    {
      name: "what the theme has",
      code: `
        h.div.class("rounded-box rounded-t-control border bg-card/75 text-sm shadow-popup");
        h.div.class("md:text-base [&_svg]:text-link hover:bg-secondary-hover");
      `,
    },
    {
      name: "a value made of the theme's own",
      code: `h.nav.class("shadow-[inset_0_-1px_var(--color-border)]");`,
    },
    {
      name: "a color of the theme that is called white",
      code: `h.span.class("text-osrs-white");`,
    },
    {
      name: "sizes and places",
      code: `h.div.class("w-[34px] grid-cols-[1fr_auto] text-center border-b-2 max-w-60 font-black inset-0");`,
    },
  ],
  invalid: [
    {
      name: "corners, shadows and sizes of Tailwind itself",
      code: `h.div.class("rounded-md shadow-lg md:text-3xl", \`p-2 rounded-tl-xl \${look}\`);`,
      errors: ["rounded-md", "shadow-lg", "md:text-3xl", "rounded-tl-xl"].map(
        loose,
      ),
    },
    {
      name: "loose grays and colors",
      code: `h.div.class("bg-white/5 hover:border-black/20 text-red-500 border-l-[#0d0d0c]");`,
      errors: [
        "bg-white/5",
        "hover:border-black/20",
        "text-red-500",
        "border-l-[#0d0d0c]",
      ].map(loose),
    },
    {
      name: "loose values",
      code: `h.div.class("text-[17px] rounded-[5px] bg-[linear-gradient(rgb(1_2_3),transparent)]");`,
      errors: [
        "text-[17px]",
        "rounded-[5px]",
        "bg-[linear-gradient(rgb(1_2_3),transparent)]",
      ].map(loose),
    },
  ],
});
