import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import { Nothing } from "@runeprofile/ui/nothing";
import { Table } from "@runeprofile/ui/table";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { Loaded } from "../components/loaded.ts";
import { Section } from "../components/section.ts";
import { ActiveButton, RemoveKeyButton, TierButton } from "./actions.ts";
import { TIER_LABELS } from "./api-keys-api.ts";
import { NewKeyDialog } from "./new-key-dialog.ts";
import { ListApiKeys } from "./queries.ts";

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
  view: (h, { isMaking }) => {
    const { keys } = h.queries;
    return Section(h, {
      title: "API keys",
      count: AsyncResult.isSuccess(keys) ? keys.value.length : null,
      hint: "For apps that use the public API. A partner may ask for more in a minute.",
      actions: [
        h.button
          .class(buttonClass({ variant: "primary" }))
          .attr("type", "button")
          .on("click", Message.ClickedNew())
          .children("New key"),
      ],
      children: [
        Loaded(h, keys, (keys) =>
          keys.length === 0
            ? Nothing(h, "No keys yet.").key("none")
            : Table(h, {
                children: [
                  h.thead(
                    h.tr(
                      h.th("Name"),
                      h.th("Tier"),
                      h.th("Status"),
                      h.th("Made"),
                      h.th.attr("colspan", "3"),
                    ),
                  ),
                  h.tbody(
                    keys.map((key) =>
                      h.tr
                        .key(key.id)
                        .attr("data-row", "")
                        .children(
                          h.td(key.name),
                          h.td(
                            Tag(
                              h,
                              TIER_LABELS[key.tier],
                              key.tier === "partner" ? "success" : "plain",
                            ),
                          ),
                          h.td(key.isActive ? "On" : Tag(h, "Off", "warning")),
                          h.td
                            .class("text-muted-foreground")
                            .children(TimeAgo(h, key.createdAt)),
                          h.td
                            .class("w-px")
                            .children(
                              TierButton(h, {
                                key: `tier ${key.id}`,
                                props: key,
                              }),
                            ),
                          h.td.class("w-px").children(
                            ActiveButton(h, {
                              key: `active ${key.id}`,
                              props: key,
                            }),
                          ),
                          h.td.class("w-px").children(
                            RemoveKeyButton(h, {
                              key: `remove ${key.id}`,
                              props: key,
                            }),
                          ),
                        ),
                    ),
                  ),
                ],
              }).key("keys"),
        ),
        isMaking &&
          NewKeyDialog(h, {
            key: "new",
            onEmit: { Closed: () => Message.ClosedNew() },
          }),
      ],
    });
  },
});
