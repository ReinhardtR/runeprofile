import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { noWholeSearchKey } from "./no-whole-search-key.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const search = { messageId: "search" };

new RuleTester().run("no-whole-search-key", noWholeSearchKey, {
  valid: [
    {
      name: "the part of the address it is about",
      code: `h.div.key(search.view ?? "xp").children(lists);`,
    },
    {
      name: "a list that starts over with its own filters",
      code: `
        const filters = filtersOf(search);
        Tasks(h, { key: Object.values(filters).join(), props: { filters } });
      `,
    },
    {
      name: "the path of a page, without what comes after it",
      code: `ProfilePage(h, { key: AppRoute.printPath(route), props: { search } });`,
    },
    {
      name: "a word someone looks for",
      code: `h.li.key(searches.join()).children(search);`,
    },
  ],
  invalid: [
    {
      name: "everything in the address (open lists closed when a boss was picked)",
      code: `h.div.key(Object.values(search).join(" ")).class("mt-4 grid gap-4");`,
      errors: [search],
    },
    {
      name: "the same under another name",
      code: `
        const view = (h) => {
          const id = JSON.stringify(h.props.search);
          return Lists(h, { key: \`lists \${id}\`, props });
        };
      `,
      errors: [search],
    },
    {
      name: "the whole address",
      code: `ProgressPage(h, { key: AppRoute.print(route), props });`,
      errors: [search],
    },
  ],
});
