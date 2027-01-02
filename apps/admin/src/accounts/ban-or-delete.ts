import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import { MenuButton } from "@runeprofile/ui/menu-button";

import { BanDialog } from "../bans/ban-dialog.ts";
import { Account } from "./account.ts";
import { DeleteAccountDialog } from "./delete-account-dialog.ts";
import { knownAs } from "./known-as.ts";

const Dialog = Schema.Literals(["Ban", "Delete"]);

const Message = UiSchema.TaggedEnum({ Opened: { dialog: Dialog }, Closed: {} });

const ITEMS = [
  { value: "Ban", label: "Ban…", isDangerous: true },
  { value: "Delete", label: "Delete…", isDangerous: true },
];

/** Someone who is banned can still be deleted. */
export const BanOrDelete = Html.component({
  name: "BanOrDelete",
  props: Schema.Struct({ account: Account }),
  model: Schema.Struct({ dialog: Schema.NullOr(Dialog) }),
  message: Message,
}).make({
  init: () => ({ dialog: null }),
  update: {
    Opened: (_, { dialog }) => ({ dialog }),
    Closed: () => ({ dialog: null }),
  },
  view: (h, { dialog }) => {
    const { bannedName, id: accountId } = h.props.account;
    const username = knownAs(h.props.account);
    const onEmit = { Closed: () => Message.Closed() };
    return h.div.children(
      bannedName === null
        ? MenuButton(h, {
            key: "menu",
            props: {
              label: "Ban or delete",
              isDangerous: true,
              items: ITEMS,
            },
            onEmit: {
              Picked: ({ value }) =>
                Message.Opened({ dialog: value === "Ban" ? "Ban" : "Delete" }),
            },
          })
        : h.button
            .key("delete")
            .class(buttonClass({ variant: "danger" }))
            .attr("type", "button")
            .on("click", Message.Opened({ dialog: "Delete" }))
            .children("Delete"),
      dialog === "Ban" &&
        BanDialog(h, {
          key: "ban-dialog",
          props: { accountId, username, hasProfile: true },
          onEmit,
        }),
      dialog === "Delete" &&
        DeleteAccountDialog(h, {
          key: "delete-dialog",
          props: { accountId, username },
          onEmit,
        }),
    );
  },
});
