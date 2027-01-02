import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { pointerLeaves } from "./pointer-leaves.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const stays = {
  messageId: "stays",
  data: { enter: "pointerenter", leave: "pointerleave" },
};

const update = `
  const update = {
    Pointed: ($, { day }) => $.evolve({ pointed: day }),
    Approached: ($, { username }) => $.run(Preload.make({ username })),
  };
`;

new RuleTester().run("pointer-leaves", pointerLeaves, {
  valid: [
    {
      name: "one that hears it leave, on the element around it",
      code: `
        ${update}
        h.div.on("pointerleave", Message.Left()).children(
          h.button.on("pointerenter", Message.Pointed({ day })),
        );
      `,
    },
    {
      name: "one that only starts something",
      code: `
        ${update}
        h.li.on("pointerenter", Message.Approached({ username }));
      `,
    },
  ],
  invalid: [
    {
      name: "one that keeps where the pointer is",
      code: `
        ${update}
        h.button
          .on("pointerenter", ({ pointerType }) =>
            pointerType === "mouse" ? Message.Pointed({ day }) : undefined,
          )
          .on("blur", Message.Left());
      `,
      errors: [stays],
    },
    {
      name: "one whose update is somewhere else",
      code: `h.li.on("pointerenter", Message.Entered());`,
      errors: [stays],
    },
  ],
});
