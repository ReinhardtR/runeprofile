import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { AccountId } from "@runeprofile/domain/account";
import { buttonClass } from "@runeprofile/ui/button";

import { AllowButton } from "./actions.ts";
import { BanDialog } from "./ban-dialog.ts";

const Message = UiSchema.TaggedEnum({ ClickedBan: {}, ClosedBan: {} });

export const RefusedActions = Html.component({
  name: "RefusedActions",
  props: Schema.Struct({
    accountId: AccountId,
    username: Schema.String,
    isAllowed: Schema.Boolean,
  }),
  model: Schema.Struct({ isBanning: Schema.Boolean }),
  message: Message,
}).make({
  init: () => ({ isBanning: false }),
  update: {
    ClickedBan: () => ({ isBanning: true }),
    ClosedBan: () => ({ isBanning: false }),
  },
  view: (h, { isBanning }) => {
    const { accountId, isAllowed, username } = h.props;
    return h.div.class("flex items-center gap-2").children(
      AllowButton(h, {
        key: "allow",
        props: { accountId, username, isAllowed },
      }),
      h.button
        .key("ban")
        .class(buttonClass({ variant: "danger" }))
        .attrs({ type: "button", "aria-label": `Ban ${username}` })
        .on("click", Message.ClickedBan())
        .children("Ban"),
      isBanning &&
        BanDialog(h, {
          key: "ban-dialog",
          props: { accountId, username, hasProfile: false },
          onEmit: { Closed: () => Message.ClosedBan() },
        }),
    );
  },
});
