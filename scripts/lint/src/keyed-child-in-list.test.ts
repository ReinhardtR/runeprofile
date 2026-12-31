import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { keyedChildInList } from "./keyed-child-in-list.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const child = (name: string) => ({ messageId: "child", data: { name } });
const row = { messageId: "row" };

new RuleTester().run("keyed-child-in-list", keyedChildInList, {
  valid: [
    {
      name: "a component with a key",
      code: `filters.map((filter) => GameSelect(h, { key: filter.label, props: { filter } }));`,
    },
    {
      name: "rows without anything to keep",
      code: `h.ul(names.map((name) => h.li(name)));`,
    },
    {
      name: "a view function, which has no props",
      code: `rows.map((row) => Row(h, { row }));`,
    },
    {
      name: "a component for one value that may be there",
      code: `Option.map(player, (player) => Card(h, { props: { player } }));`,
    },
    {
      name: "one or the other",
      code: `
        const Top = (h) => Card(h, { props });
        const view = (h) => h.div.children(isOpen ? Card(h, { props: a }) : Card(h, { props: b }));
        const page = (h) => {
          if (isOpen) return Top(h);
          return h.div.children(Top(h));
        };
      `,
    },
    {
      name: "a kit element, which is part of its caller",
      code: `names.map((name) => Button(h, { props: { disabled } }).children(name));`,
    },
    {
      name: "options that come from elsewhere",
      code: `rows.map((row) => Card(h, { ...options, props: { row } }));`,
    },
    {
      name: "a field in a row with a key, in any order",
      code: `
        rows.map((row) => h.li.key(row.id).children(h.input.value(row.name)));
        rows.map((row) => h.li.children(h.input.value(row.name)).key(row.id));
        rows.map((row) => menu.item({ element: h.div.key(row.id) }).children(h.canvas.onMount(Draw())));
      `,
    },
    {
      name: "fields of a list that can't change",
      languageOptions: { parserOptions: { lang: "ts" } },
      code: `
        const TABS = ["xp", "log"] as const;
        TABS.map((tab) => h.input.attr("value", tab));
      `,
    },
  ],
  invalid: [
    {
      name: "a component without a key, in a row that has one",
      code: `
        filters.map((filter) =>
          h.div.key(filter.label).children(
            GameSelect(h, { props: { filter }, onEmit: pick }),
          ),
        );
      `,
      errors: [child("GameSelect")],
    },
    {
      name: "a headless component, after something else",
      code: `
        Array.map(fields, (field) => {
          const label = field.name;
          return Field(h, { view: (parts) => parts.root(h.div) });
        });
      `,
      errors: [child("Field")],
    },
    {
      name: "also in a list that can't change",
      code: `[1, 2].map((size) => Badge(h, { props: { size } }));`,
      errors: [child("Badge")],
    },
    {
      name: "from a function that is called more than once",
      code: `
        const view = (h) => {
          const Field = (options) => h.div.children(GameSelect(h, { props: options }));
          return h.div.children(Field(TIERS), Field(TYPES));
        };
      `,
      errors: [child("GameSelect")],
    },
    {
      name: "from a function that is called for each item",
      code: `
        const Row = (h, row) => h.li.key(row.id).children(Badge(h, { props: { row } }));
        const List = (h, rows) => h.ul(rows.map((row) => Row(h, row)));
      `,
      errors: [child("Badge")],
    },
    {
      name: "two next to each other",
      code: `const view = (h) => h.div.children(Strip(h, { props: a }), isOpen && Strip(h, { props: b }));`,
      errors: [child("Strip"), child("Strip")],
    },
    {
      name: "one of several components, picked by name",
      code: `
        queues.map((queue) =>
          h.div.key(queue).children(TRY_AGAIN[queue](h, { props: { isAsking } })),
        );
      `,
      errors: [child("TRY_AGAIN")],
    },
    {
      name: "a field in a row without a key",
      code: `model.rows.map((row) => h.li.children(h.input.value(row.name)));`,
      errors: [row],
    },
    {
      name: "a mount in a row without a key",
      code: `players.map((player) => h.canvas.class("stage").onMount(Draw(player)));`,
      errors: [row],
    },
  ],
});
