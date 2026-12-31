import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { definitionsAtModuleLevel } from "./definitions-at-module-level.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const definition = (name: string) => ({
  messageId: "definition",
  data: { name },
});

new RuleTester().run("definitions-at-module-level", definitionsAtModuleLevel, {
  valid: [
    {
      name: "made once, and drawn many times",
      code: `
        const CardInTurn = inTurn("profile", Card);
        const Measure = Mount.make("Measure", {}, measure);
        class SaveNote extends Command.Service()("SaveNote", {}) {}
        const Page = Html.component({ name: "Page" }).make({
          view: (h) => h.div.onMount(Measure()).children(CardInTurn(h, { props })),
        });
      `,
    },
    {
      name: "a function that makes them, called by the file itself",
      code: `
        const page = (name, load) => Component.lazy(name, load);
        const HomePage = page("HomePage", () => import("./home-page.ts"));
      `,
    },
    {
      name: "a function that makes them for other files",
      code: `
        export function tryAgain(query) {
          const AskAgain = Command.make("AskAgain", {}, () => Query.invalidate(query));
          return Html.component({ name: "TryAgain" }).make({ update: () => AskAgain.make() });
        }
      `,
    },
    {
      name: "a function that makes them, called by another one",
      code: `
        const wait = (name) => Command.make(name, {}, sleep);
        const both = (name) => [wait(name), wait(name + "2")];
        export const [Short, Long] = both("Wait");
      `,
    },
    {
      name: "using one that exists",
      code: `
        const Page = Html.component({}).make({
          update: { Saved: ($) => $.run(SaveNote.make({ note })) },
          subscriptions: () => [Subscription.make("autosave", edits, build)],
        });
      `,
    },
    {
      name: "picking one that exists",
      code: `
        const Badge = (h, { kind }) => {
          const Icon = iconOf(kind);
          const Other = ICONS[kind];
          const Third = iconOf(Kind.Pet);
          return h.span.children(Icon(h, {}), Other(h, {}), Third(h, {}));
        };
      `,
    },
  ],
  invalid: [
    {
      name: "two wrappers made inside a view (the character and the stats started over at each click)",
      code: `
        const Panels = (h, { profile, isScaled }) => {
          const id = isScaled ? PROFILE_ID : EXAMPLE_ID;
          const CharacterCardInTurn = inTurn(id, CharacterCard);
          const StatsPanelInTurn = inTurn(id, StatsPanel);
          return h.div.children(
            CharacterCardInTurn(h, { props: { profile } }),
            StatsPanelInTurn(h, { props: { profile } }),
          );
        };
      `,
      errors: [definition("inTurn"), definition("inTurn")],
    },
    {
      name: "a wrapper used where it's made",
      code: `const view = (h) => h.div.children(inTurn(id, Card)(h, { props }));`,
      errors: [definition("inTurn")],
    },
    {
      name: "a component inside a view",
      code: `
        const List = Html.component({}).make({
          view: (h, { ids }) => {
            const Row = Html.component({ name: "Row" }).make({});
            return h.ul(ids.map((id) => Row(h, { key: id })));
          },
        });
      `,
      errors: [definition("Html.component")],
    },
    {
      name: "a mount inside a view",
      code: `
        const Card = (h, { padding }) => {
          const Measure = Mount.make("Measure", {}, (node) => node.offsetWidth - padding);
          return h.div.onMount(Measure());
        };
      `,
      errors: [definition("Mount.make")],
    },
    {
      name: "a Command inside update",
      code: `
        const Note = Html.component({}).make({
          update: {
            ClickedSave: ($) => $.run(Command.make("StoreNote", {}, () => save($.props.id)).make()),
          },
        });
      `,
      errors: [definition("Command.make")],
    },
    {
      name: "a function that makes one, called by a view",
      code: `
        const late = (name) => Component.lazy(name, load);
        const view = (h) => h.div.children(late("Card")(h, {}));
      `,
      errors: [definition("Component.lazy")],
    },
    {
      name: "a function that makes one, given as update",
      code: `
        const update = ($) => $.run(Command.make("Save", {}, save).make());
        const Note = Html.component({}).make({ update: update });
      `,
      errors: [definition("Command.make")],
    },
    {
      name: "a query inside a function",
      code: `
        const load = (id) => Effect.gen(function* () {
          class GetNote extends UiHttpApi.QueryService()("GetNote", {}) {}
          return yield* Query.fetch(GetNote, { id });
        });
      `,
      errors: [definition("UiHttpApi.QueryService")],
    },
    {
      name: "one for each round of a loop",
      code: `for (const color of COLORS) mounts.set(color, Mount.make("Paint", {}, paint(color)));`,
      errors: [definition("Mount.make")],
    },
  ],
});
