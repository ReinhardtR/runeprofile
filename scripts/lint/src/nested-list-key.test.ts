import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { nestedListKey } from "./nested-list-key.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const nested = (name: string) => ({ messageId: "nested", data: { name } });

new RuleTester().run("nested-list-key", nestedListKey, {
  valid: [
    {
      name: "a key with both in it",
      code: `
        days.map(([day, activities]) =>
          activities.map(({ username }) =>
            PlayerDay(h, { key: \`\${day} \${username}\`, props: {} }),
          ),
        );
      `,
    },
    {
      name: "a key that was made of both before",
      code: `
        days.map(([day, activities]) =>
          activities.map(({ username }) => {
            const key = [day, username].join(" ");
            return PlayerDay(h, { key, props: {} });
          }),
        );
      `,
    },
    {
      name: "one list",
      code: `players.map(({ id }) => PlayerDay(h, { key: id, props: {} }));`,
    },
    {
      name: "elements, which only need another key than their siblings",
      code: `
        days.map((day) => h.ul.key(day.id).children(
          day.players.map((name) => h.li.key(name).children(name)),
        ));
      `,
    },
  ],
  invalid: [
    {
      name: "a key of the inner item only",
      code: `
        [...days].map(([day, activities]) =>
          h.section.key(day).children(
            [...Map.groupBy(activities, nameOf)].map(([username, activities]) =>
              PlayerDay(h, { key: username, props: { activities } }),
            ),
          ),
        );
      `,
      errors: [nested("PlayerDay")],
    },
  ],
});
