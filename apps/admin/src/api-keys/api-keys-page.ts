import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import { Nothing } from "@runeprofile/ui/nothing";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { Loaded } from "../components/loaded.ts";
import { Row } from "../components/row.ts";
import { Section } from "../components/section.ts";
import { ActiveButton, RemoveKeyButton, TierButton } from "./actions.ts";
import { type ApiKey, TIER_LABELS } from "./api-keys-api.ts";
import { NewKeyDialog } from "./new-key-dialog.ts";
import { ListApiKeys } from "./queries.ts";

const Message = UiSchema.TaggedEnum({ ClickedNew: {}, ClosedNew: {} });

const KeyRow = <M>(h: Html.H<M>, key: ApiKey) => {
  const { createdAt, id, isActive, name, tier } = key;
  return Row(h, {
    key: id,
    title: [
      h.span.key("name").class("font-semibold").children(name),
      Tag(h, TIER_LABELS[tier], tier === "partner" ? "success" : "plain").key(
        "tier",
      ),
      !isActive && Tag(h, "Off", "warning").key("off"),
    ],
    details: [h.span.key("made").children("Made ", TimeAgo(h, createdAt))],
    actions: [
      TierButton(h, { key: `tier ${id}`, props: key }),
      ActiveButton(h, { key: `active ${id}`, props: key }),
      RemoveKeyButton(h, { key: `remove ${id}`, props: key }),
    ],
  });
};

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
            : h.ul.key("keys").children(keys.map((key) => KeyRow(h, key))),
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
