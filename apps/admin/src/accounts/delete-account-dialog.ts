import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { AccountId } from "@runeprofile/domain/account";
import { ModalForm } from "@runeprofile/ui/modal-form";
import { TextField } from "@runeprofile/ui/text-field";
import { failed, succeeded } from "@runeprofile/ui/toasts";

import { whatFailed } from "../api/api-error.ts";
import { RemoveAccount } from "./queries.ts";

const Message = UiSchema.TaggedEnum({
  UpdatedName: { value: Schema.String },
  Submitted: {},
  Succeeded: {},
  Failed: { title: Schema.String, reason: Schema.String },
  RequestedClose: {},
});

const Events = UiSchema.TaggedEnum({ Closed: {} });

export const DeleteAccountDialog = Html.component({
  name: "DeleteAccountDialog",
  props: Schema.Struct({ accountId: AccountId, username: Schema.String }),
  model: Schema.Struct({ typed: Schema.String, isBusy: Schema.Boolean }),
  message: Message,
  restore: false,
  events: Events,
}).make({
  init: () => ({ typed: "", isBusy: false }),
  update: {
    UpdatedName: ($, { value }) => $.evolve({ typed: value }),
    Submitted: ($) => {
      const { accountId, username } = $.props;
      return $.model.isBusy || $.model.typed !== username
        ? $.model
        : $.evolve({ isBusy: true }).run(
            RemoveAccount.make({ payload: { accountId } }).pipe(
              Command.match({
                onSuccess: () => Message.Succeeded(),
                onFailure: (failure) =>
                  Message.Failed(
                    whatFailed(failure, {
                      failed: `Could not delete ${username}`,
                      unsure: `${username} may be deleted`,
                      look: "Search for them before you try again.",
                    }),
                  ),
              }),
            ),
          );
    },
    Succeeded: ($) =>
      $.emit(Events.Closed()).send(
        ToastProvider,
        succeeded(`Deleted ${$.props.username}`),
      ),
    Failed: ($, { reason, title }) =>
      $.evolve({ isBusy: false }).send(ToastProvider, failed(title, reason)),
    RequestedClose: ($) => $.emit(Events.Closed()),
  },
  view: (h, { isBusy, typed }) => {
    const { username } = h.props;
    return ModalForm(h, {
      title: `Delete ${username}?`,
      description:
        "The profile and everything in it goes. This can't be undone. The next sync makes a new one.",
      submit: "Delete",
      isDangerous: true,
      isDisabled: typed !== username,
      isBusy,
      onSubmit: () => Message.Submitted(),
      onClose: () => Message.RequestedClose(),
      children: [
        TextField(h, {
          key: "name",
          label: `Type ${username} to confirm`,
          value: typed,
          onUpdate: (value) => Message.UpdatedName({ value }),
        }),
      ],
    });
  },
});
