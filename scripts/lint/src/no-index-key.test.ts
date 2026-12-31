import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { noIndexKey } from "./no-index-key.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const index = (name: string) => ({ messageId: "index", data: { name } });

new RuleTester().run("no-index-key", noIndexKey, {
  valid: [
    {
      name: "a key of the item",
      code: `
        rows.map((row, index) => h.li.key(row.id).children(\`\${index + 1}\`));
        ids.map((_, index) => h.li.key(ids[index]));
      `,
    },
    {
      name: "places that hold no item",
      code: `
        Array.makeBy(3, (index) => h.div.key(\`\${index}\`));
        Array.from({ length: 8 }, (_, index) => h.div.key(\`\${index}\`));
      `,
    },
    {
      name: "a list that can't change",
      code: `
        const DAYS = ["Mon", "", "Wed"];
        DAYS.map((day, index) => h.span.key(\`\${index}\`).children(day));
        ["Mon", ""].map((day, index) => h.span.key(\`\${index}\`));
      `,
    },
    {
      name: "a key of something else",
      code: `rows.map((row, index) => cache.set({ key: index }));`,
    },
  ],
  invalid: [
    {
      name: "the key of an element",
      code: `rows.map((row, index) => h.li.key(\`row-\${index}\`));`,
      errors: [index("index")],
    },
    {
      name: "together with the item",
      code: `rows.map((row, i) => h.li.key(row.id + ":" + i));`,
      errors: [index("i")],
    },
    {
      name: "the key of a component, through a variable",
      code: `
        rows.slice(0, 5).map((row, i) => {
          const key = String(i);
          return Card(h, { key, props: { row } });
        });
      `,
      errors: [index("i")],
    },
    {
      name: "with Effect's Array",
      code: `Array.map(rows, (row, i) => h.li.key(i.toString()));`,
      errors: [index("i")],
    },
  ],
});
