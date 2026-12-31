import { Schema } from "effect";
import { Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { toMinute } from "../api/timestamp.ts";
import { Loaded } from "../components/loaded.ts";
import { ActiveButton, RemoveKeyButton, TierButton } from "./actions.ts";
import { NewKeyDialog } from "./new-key-dialog.ts";
import { ListApiKeys } from "./queries.ts";

const HEADINGS = ["Name", "Tier", "Status", "Made (UTC)", ""];

const Message = UiSchema.TaggedEnum({ ClickedNew: {}, ClosedNew: {} });

export const ApiKeysPage = Html.component({
  name: "ApiKeysPage",
  model: Schema.Struct({ isMaking: Schema.Boolean }),
  message: Message,
  queries: { keys: { query: ListApiKeys, args: () => ({}) } },
}).make({
  init: () => ({ isMaking: false }),
  update: {
    ClickedNew: () => ({ isMaking: true }),
    ClosedNew: () => ({ isMaking: false }),
  },
  head: () => [Head.title("API keys")],
  view: (h, { isMaking }) =>
    h.section.class("stack").children(
      h.div
        .class("row justify-between")
        .children(
          h.h1.class("title").children("API keys"),
          h.button
            .class("button button-main")
            .on("click", Message.ClickedNew())
            .children("New key"),
        ),
      Loaded(h, h.queries.keys, (keys) =>
        keys.length === 0
          ? h.p.class("hint").children("No keys yet.")
          : h.table
              .class("table")
              .children(
                h.caption
                  .class("hint text-left")
                  .children(
                    `${keys.length} ${keys.length === 1 ? "key" : "keys"}`,
                  ),
                h.thead(h.tr(HEADINGS.map((heading) => h.th(heading)))),
                h.tbody(
                  keys.map((key) =>
                    h.tr
                      .key(key.id)
                      .children(
                        h.td(key.name),
                        h.td(h.span.class("badge").children(key.tier)),
                        h.td(key.isActive ? "Works" : "Deactivated"),
                        h.td(toMinute(key.createdAt)),
                        h.td(
                          h.div
                            .class("row justify-end")
                            .children(
                              TierButton(h, { key: "tier", props: key }),
                              ActiveButton(h, { key: "active", props: key }),
                              RemoveKeyButton(h, { key: "remove", props: key }),
                            ),
                        ),
                      ),
                  ),
                ),
              ),
      ),
      isMaking &&
        NewKeyDialog(h, {
          key: "new",
          onEmit: { Closed: () => Message.ClosedNew() },
        }),
    ),
});
