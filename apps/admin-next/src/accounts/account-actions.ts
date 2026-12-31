import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Menu, ToastProvider } from "effect/ui/kit";

import { messageOf } from "../api/api-error.ts";
import { BanDialog } from "../bans/ban-dialog.ts";
import { failed, succeeded } from "../components/toasts.ts";
import { Account } from "./account.ts";
import { DeleteAccountDialog } from "./delete-account-dialog.ts";
import { EditAccountDialog } from "./edit-account-dialog.ts";
import { PerksDialog } from "./perks-dialog.ts";
import { PERKS } from "./perks.ts";
import { SetResync } from "./queries.ts";

const Dialog = Schema.Literals(["Edit", "Perks", "Ban", "Delete"]);

const Message = UiSchema.TaggedEnum({
  OpenedDialog: { dialog: Dialog },
  ClosedDialog: {},
  Renamed: { username: Schema.String },
  RequestedMenu: { isOpen: Schema.Boolean },
  PickedResync: {},
  SavedResync: { isQueued: Schema.Boolean },
  FailedResync: { reason: Schema.String },
});

const Events = UiSchema.TaggedEnum({ Renamed: { username: Schema.String } });

const itemsFor = (account: Account) => [
  {
    value: "Resync",
    label: account.isResyncQueued ? "Cancel resync" : "Queue a full resync",
  },
  ...(account.bannedName === null ? [{ value: "Ban", label: "Ban" }] : []),
  { value: "Delete", label: "Delete" },
];

export const AccountActions = Html.component({
  name: "AccountActions",
  props: Schema.Struct({ account: Account }),
  model: Schema.Struct({
    dialog: Schema.NullOr(Dialog),
    isMenuOpen: Schema.Boolean,
  }),
  message: Message,
  events: Events,
}).make({
  init: () => ({ dialog: null, isMenuOpen: false }),
  update: {
    OpenedDialog: (_, { dialog }) => ({ dialog, isMenuOpen: false }),
    ClosedDialog: ($) => $.evolve({ dialog: null }),
    Renamed: ($, message) => $.evolve({ dialog: null }).emit(message),
    RequestedMenu: ($, { isOpen }) => $.evolve({ isMenuOpen: isOpen }),
    PickedResync: ($) => {
      const { id, isResyncQueued } = $.props.account;
      const isQueued = !isResyncQueued;
      return $.evolve({ isMenuOpen: false }).run(
        SetResync.make({ payload: { accountId: id, isQueued } }).pipe(
          Command.match({
            onSuccess: () => Message.SavedResync({ isQueued }),
            onFailure: (failure) =>
              Message.FailedResync({ reason: messageOf(failure) }),
          }),
        ),
      );
    },
    SavedResync: ($, { isQueued }) =>
      $.send(
        ToastProvider,
        succeeded(
          isQueued
            ? `The next sync of ${$.props.account.username} sends everything`
            : `No resync for ${$.props.account.username}`,
        ),
      ),
    FailedResync: ($, { reason }) =>
      $.send(ToastProvider, failed("Could not change the resync", reason)),
  },
  view: (h, { dialog, isMenuOpen }) => {
    const { account } = h.props;
    const close = { Closed: () => Message.ClosedDialog() };
    const items = itemsFor(account);
    return h.div.class("row").children(
      h.button
        .class("button")
        .on("click", Message.OpenedDialog({ dialog: "Edit" }))
        .children("Edit"),
      h.button
        .class("button")
        .attr(
          "title",
          account.perks.map((perk) => PERKS[perk].label).join(", ") ||
            "No perks given",
        )
        .on("click", Message.OpenedDialog({ dialog: "Perks" }))
        .children(
          "Perks",
          account.perks.length > 0 && ` (${account.perks.length})`,
        ),
      Menu(h, {
        key: "more",
        props: { open: isMenuOpen, items, align: "end" },
        onEmit: {
          RequestedOpen: () => Message.RequestedMenu({ isOpen: true }),
          RequestedClose: () => Message.RequestedMenu({ isOpen: false }),
          Picked: ({ value }) =>
            value === "Ban" || value === "Delete"
              ? Message.OpenedDialog({ dialog: value })
              : Message.PickedResync(),
          Highlighted: () => undefined,
          RequestedQuery: () => undefined,
          Settled: () => undefined,
        },
        view: (menu) =>
          h.div(
            menu
              .trigger({ element: h.button.class("button") })
              .children("More"),
            menu
              .positioner(h.div)
              .children(
                menu
                  .popup(h.div.class("options"))
                  .children(
                    items.map(({ label, value }) =>
                      menu
                        .item({ element: h.div.class("option"), value })
                        .children(label),
                    ),
                  ),
              ),
          ),
      }),
      account.isResyncQueued &&
        h.span.key("resync").class("badge").children("Resync queued"),
      dialog === "Edit" &&
        EditAccountDialog(h, {
          key: "edit",
          props: { account },
          onEmit: {
            ...close,
            Renamed: ({ username }) => Message.Renamed({ username }),
          },
        }),
      dialog === "Perks" &&
        PerksDialog(h, { key: "perks", props: { account }, onEmit: close }),
      dialog === "Ban" &&
        BanDialog(h, {
          key: "ban",
          props: {
            accountId: account.id,
            username: account.username,
            hasProfile: true,
          },
          onEmit: close,
        }),
      dialog === "Delete" &&
        DeleteAccountDialog(h, {
          key: "delete",
          props: { accountId: account.id, username: account.username },
          onEmit: close,
        }),
    );
  },
});
