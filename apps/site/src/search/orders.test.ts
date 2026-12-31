import { assert, describe, it } from "@effect/vitest";
import type { Component } from "effect/ui";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";

import { PlayerSearch } from "./player-search.ts";
import { SearchDialog } from "./search-dialog.ts";

type Message = Component.Message<typeof SearchDialog>;

const messages: ReadonlyArray<Message> = [
  { _tag: "Typed", query: "exa" },
  { _tag: "Typed", query: "" },
  { _tag: "Picked", username: "Example" },
  { _tag: "RequestedClose" },
  { _tag: "Settled", open: true },
  { _tag: "Settled", open: false },
];

describe("the search", () => {
  it("starts empty again after it closed, in whatever order", () => {
    Story.explore(
      SearchDialog,
      {},
      {
        messages,
        commands: [[Router.Push, { success: ["navigated"] }]],
        shared: [[PlayerSearch, { isOpen: true, wasOpened: true }]],
        transition: ({ message, before, after }) => {
          if (message._tag === "Settled" && !message.open) {
            assert.strictEqual(after.query, "");
          } else if (message._tag !== "Typed") {
            assert.strictEqual(after.query, before.query);
          }
        },
        depth: 5,
      },
    );
  });
});
