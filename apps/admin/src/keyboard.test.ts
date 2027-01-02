// @vitest-environment happy-dom
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Router } from "effect/ui";
import { HtmlHydrate, HtmlServer } from "effect/ui/html";
import { vi } from "vitest";

import { App } from "./app.ts";
import { AppRoute } from "./routes.ts";
import { candidate, exampleAnswers } from "./testing/example-answers.ts";
import { accountIdOf } from "./testing/rows.ts";
import { exampleApi, json } from "./testing/with-app.ts";

const soon = Effect.sleep("60 millis");

const send = (
  type: "keydown" | "keyup",
  key: string,
  more: KeyboardEventInit = {},
) =>
  Effect.suspend(() => {
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent(type, {
        key,
        code: key,
        bubbles: true,
        cancelable: true,
        ...more,
      }),
    );
    return soon;
  });

const press = (key: string, more?: KeyboardEventInit) =>
  send("keydown", key, more);
const release = (key: string) => send("keyup", key);

const focused = () => document.activeElement?.textContent ?? "";
const title = () => document.querySelector("#open-entry h2")?.textContent;

/** The page as in a browser, where something can have the focus. */
const inBrowser = <A, E, R>(
  url: string,
  test: Effect.Effect<A, E, R>,
  answers?: Parameters<typeof exampleApi>[0],
) =>
  Effect.gen(function* () {
    const props = Router.props(AppRoute);
    const { html, state } = yield* HtmlServer.renderToHtml(App, props);
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.replaceChildren(container);
    yield* HtmlHydrate.hydrateEffect(App, props, container, state);
    yield* Effect.sleep("150 millis");
    return yield* test;
  }).pipe(
    Effect.scoped,
    Effect.provide([
      Router.memory({ routes: AppRoute, url }),
      exampleApi(answers).layer,
    ]),
  );

describe("without a mouse", () => {
  it.live("goes over what waits, into it and back", () =>
    inBrowser(
      "/",
      Effect.gen(function* () {
        yield* press("ArrowDown");
        const first = focused();
        yield* press("ArrowDown");
        assert.notStrictEqual(focused(), first);
        assert.include(focused(), "The Pax has a new page");
        assert.strictEqual(title(), "Is this fine for The Pax?");
        yield* press("Enter");
        yield* press("Enter", { repeat: true });
        assert.include(focused(), "The Pax has a new page");
        yield* release("Enter");
        assert.strictEqual(focused(), "Approve");
        yield* press("Escape");
        assert.include(focused(), "The Pax has a new page");
        yield* press("ArrowUp");
        assert.strictEqual(focused(), first);
      }),
    ),
  );

  it.live("goes to the answers of every question", () =>
    Effect.gen(function* () {
      for (const [show, answer] of [
        ["names", "Give it to Ex Iron"],
        ["refused", "Let in"],
        ["items", "Use the game's items"],
      ] as const) {
        yield* inBrowser(
          `/?show=${show}`,
          Effect.gen(function* () {
            yield* press("ArrowDown");
            yield* soon;
            yield* press("Enter");
            yield* release("Enter");
            assert.strictEqual(focused(), answer);
          }),
        );
      }
    }),
  );

  const turnDown = Effect.gen(function* () {
    const click = (label: string) => {
      const control = document.querySelector<HTMLElement>(label);
      assert.isNotNull(control);
      control.focus();
      control.click();
      return soon;
    };
    yield* click("[aria-label^='Turn down the claim of Ex Claimer']");
    yield* click("[role=dialog] [type=submit]");
    yield* soon;
  });

  it.live("goes on with the next claim once one is turned down", () => {
    const next = {
      ...candidate,
      accountId: accountIdOf("Ex Next"),
      username: "Ex Next",
    };
    let claims = [candidate, next];
    return inBrowser(
      "/?show=clan-claims",
      Effect.gen(function* () {
        yield* turnDown;
        assert.match(focused(), /^EEx Next claims The Pax/);
        yield* press("Enter");
        yield* release("Enter");
        assert.strictEqual(focused(), "Make Ex Next the owner");
      }),
      {
        "/clan-owners": () => json(claims),
        "/clan-owners/deny": () => {
          claims = [next];
          return undefined;
        },
      },
    );
  });

  it.live("stays at a claim that is turned down on the page of a clan", () => {
    const found = exampleAnswers["/clan-owners/find"] as object;
    let status = "pending";
    return inBrowser(
      "/clan/The%20Pax",
      Effect.gen(function* () {
        yield* turnDown;
        assert.match(focused(), /^The Pax has.*You turned Ex Claimer down$/);
      }),
      {
        "/clan-owners/find": () =>
          json({
            ...found,
            candidates: [
              { ...candidate, claim: { ...candidate.claim, status } },
            ],
          }),
        "/clan-owners/deny": () => {
          status = "denied";
          return undefined;
        },
      },
    );
  });

  it.live("goes over the rows of a player, in the same column", () =>
    inBrowser(
      "/player/Example",
      Effect.gen(function* () {
        const label = () => document.activeElement?.getAttribute("aria-label");
        yield* press("ArrowDown");
        assert.match(`${label()}`, /^Select .*11:00:00$/);
        yield* press("ArrowDown");
        assert.match(`${label()}`, /^Select .*10:00:00$/);
        document
          .querySelector<HTMLElement>("[aria-label^='Delete \"Reached']")
          ?.focus();
        yield* press("ArrowDown");
        assert.match(`${label()}`, /^Delete .*10:00:00"$/);
      }),
    ),
  );

  it.live("opens the search from anywhere, and closes it", () =>
    inBrowser(
      "/api-keys",
      Effect.gen(function* () {
        const dialog = () => document.querySelector("[role=dialog]");
        yield* press("k", { ctrlKey: true });
        yield* soon;
        assert.isNotNull(dialog());
        const field = document.querySelector<HTMLInputElement>(
          "[role=dialog] input",
        );
        assert.isNotNull(field);
        assert.strictEqual(document.activeElement, field);
        field.value = "exam";
        field.dispatchEvent(new Event("input", { bubbles: true }));
        yield* soon;
        yield* press("Escape");
        yield* soon;
        assert.isNull(dialog());
      }),
    ),
  );

  it.live("closes a list with Escape, and then the dialog around it", () =>
    inBrowser(
      "/player/Example",
      Effect.gen(function* () {
        const find = (selector: string) =>
          document.querySelector<HTMLInputElement>(selector);
        find("[aria-label^='Edit ']")?.click();
        yield* soon;
        const field = find("[role=dialog] input[placeholder^='Type a name']");
        assert.isNotNull(field);
        field.focus();
        yield* press("ArrowDown");
        assert.strictEqual(field.getAttribute("aria-expanded"), "true");
        yield* press("Escape");
        yield* soon;
        assert.strictEqual(field.getAttribute("aria-expanded"), "false");
        assert.strictEqual(field.value, "Twisted bow");
        yield* press("Escape");
        assert.strictEqual(field.value, "Twisted bow");
        yield* soon;
        assert.isNull(find("[role=dialog]"));
      }),
      {
        "/activities/list": json({
          activities: [
            {
              id: "a1",
              type: "new_item_obtained",
              data: { itemId: 20997 },
              createdAt: "1969-12-31 11:00:00",
            },
          ],
          counts: [{ type: "new_item_obtained", count: 1 }],
        }),
      },
    ),
  );
});

it.live("shows what a tap opens, as that can be below the list", () =>
  Effect.gen(function* () {
    const shown = new Array<string>();
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (
      this: Element,
    ) {
      shown.push(this.id);
    });
    yield* inBrowser(
      "/",
      Effect.gen(function* () {
        yield* press("ArrowDown");
        assert.deepStrictEqual(shown, []);
        document
          .querySelector<HTMLElement>("li[data-row]:nth-child(2) button")
          ?.click();
        yield* soon;
        assert.deepStrictEqual(shown, ["open-entry"]);
      }),
    );
  }).pipe(Effect.ensuring(Effect.sync(() => vi.restoreAllMocks()))),
);
