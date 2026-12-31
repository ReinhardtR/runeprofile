import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { buttonClass } from "@runeprofile/ui/button";
import { ExternalIcon, PencilIcon, RefreshIcon } from "@runeprofile/ui/icons";
import { failed, succeeded } from "@runeprofile/ui/toasts";

import { messageOf } from "../api/api-error.ts";
import { outside } from "../components/profile-link.ts";
import { Account } from "./account.ts";
import { EditAccountDialog } from "./edit-account-dialog.ts";
import { knownAs } from "./known-as.ts";
import { SetResync } from "./queries.ts";

const Message = UiSchema.TaggedEnum({
  ClickedEdit: {},
  ClosedEdit: {},
  Renamed: { username: Schema.String },
  ClickedResync: {},
  SavedResync: { isQueued: Schema.Boolean },
  FailedResync: { reason: Schema.String },
});

const Events = UiSchema.TaggedEnum({ Renamed: { username: Schema.String } });

/** What is done the most, and undone the easiest. */
export const AccountActions = Html.component({
  name: "AccountActions",
  props: Schema.Struct({ account: Account }),
  model: Schema.Struct({ isEditing: Schema.Boolean }),
  message: Message,
  events: Events,
}).make({
  init: () => ({ isEditing: false }),
  update: {
    ClickedEdit: () => ({ isEditing: true }),
    ClosedEdit: () => ({ isEditing: false }),
    Renamed: ($, { username }) =>
      $.set({ isEditing: false }).emit(Events.Renamed({ username })),
    ClickedResync: ($) => {
      const { id, isResyncQueued } = $.props.account;
      const isQueued = !isResyncQueued;
      return $.run(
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
            ? `The next sync of ${knownAs($.props.account)} sends everything`
            : `${knownAs($.props.account)} isn't asked for a full sync anymore`,
        ),
      ),
    FailedResync: ($, { reason }) =>
      $.send(ToastProvider, failed("Could not change the next sync", reason)),
  },
  view: (h, { isEditing }) => {
    const { account } = h.props;
    return h.div.class("flex flex-col gap-2").children(
      account.bannedName === null &&
        h.button
          .key("edit-button")
          .class(buttonClass({ variant: "primary" }))
          .attr("type", "button")
          .on("click", Message.ClickedEdit())
          .children(PencilIcon(h).class("size-4"), "Edit"),
      h.button
        .key("resync")
        .class(buttonClass())
        .attr("type", "button")
        .disabled(h.isRunning(SetResync))
        .on("click", Message.ClickedResync())
        .children(
          RefreshIcon(h).class("size-4"),
          account.isResyncQueued
            ? "Don't ask for a full sync"
            : "Ask for a full sync",
        ),
      h.a
        .key("site")
        .class(buttonClass({ variant: "ghost" }))
        .attrs({
          href: `https://runeprofile.com/${encodeURIComponent(account.username)}`,
          ...outside,
        })
        .children(ExternalIcon(h).class("size-4"), "On the site"),
      isEditing &&
        EditAccountDialog(h, {
          key: "edit",
          props: { account },
          onEmit: {
            Closed: () => Message.ClosedEdit(),
            Renamed: ({ username }) => Message.Renamed({ username }),
          },
        }),
    );
  },
});
