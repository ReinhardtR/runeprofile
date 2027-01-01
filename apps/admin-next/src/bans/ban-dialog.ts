import { Schema, Struct } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { AccountId } from "@runeprofile/domain/account";
import { BanReason } from "@runeprofile/domain/bans";
import { BAN_REASONS } from "@runeprofile/runescape";
import { ModalForm } from "@runeprofile/ui/modal-form";
import { SelectField } from "@runeprofile/ui/select-field";
import { SwitchField } from "@runeprofile/ui/switch-field";
import { TextField } from "@runeprofile/ui/text-field";
import { failed, succeeded } from "@runeprofile/ui/toasts";

import { whatFailed } from "../api/api-error.ts";
import { BanAccount } from "./queries.ts";

const REASONS = Struct.keys(BAN_REASONS).map((value) => ({
  value,
  label: BAN_REASONS[value],
}));

const Message = UiSchema.TaggedEnum({
  PickedReason: { reason: BanReason },
  UpdatedNote: { note: Schema.String },
  ToggledDeletesProfile: { deletesProfile: Schema.Boolean },
  Submitted: {},
  Succeeded: {},
  Failed: { title: Schema.String, reason: Schema.String },
  RequestedClose: {},
});

const Events = UiSchema.TaggedEnum({ Closed: {} });

const isReason = Schema.is(BanReason);

export const BanDialog = Html.component({
  name: "BanDialog",
  props: Schema.Struct({
    accountId: AccountId,
    username: Schema.String,
    hasProfile: Schema.Boolean,
  }),
  model: Schema.Struct({
    reason: BanReason,
    note: Schema.String,
    deletesProfile: Schema.Boolean,
    isBusy: Schema.Boolean,
  }),
  message: Message,
  restore: false,
  events: Events,
}).make({
  init: ($) => ({
    reason: $.props.hasProfile ? "abuse" : "private_server",
    note: "",
    deletesProfile: false,
    isBusy: false,
  }),
  update: {
    PickedReason: ($, { reason }) => $.evolve({ reason }),
    UpdatedNote: ($, { note }) => $.evolve({ note }),
    ToggledDeletesProfile: ($, { deletesProfile }) =>
      $.evolve({ deletesProfile }),
    Submitted: ($) => {
      const { deletesProfile, isBusy, note, reason } = $.model;
      if (isBusy) return $.model;
      return $.evolve({ isBusy: true }).run(
        BanAccount.make({
          payload: {
            accountId: $.props.accountId,
            reason,
            note: note.trim() === "" ? null : note.trim(),
            deletesProfile,
            ...(!$.props.hasProfile && { expectsNoProfile: true }),
          },
        }).pipe(
          Command.match({
            onSuccess: () => Message.Succeeded(),
            onFailure: (failure) =>
              Message.Failed(
                whatFailed(failure, {
                  failed: `Could not ban ${$.props.username}`,
                  unsure: `${$.props.username} may be banned`,
                  look: "Look in the list of bans before you try again.",
                }),
              ),
          }),
        ),
      );
    },
    Succeeded: ($) =>
      $.emit(Events.Closed()).send(
        ToastProvider,
        succeeded(`${$.props.username} is banned`),
      ),
    Failed: ($, { reason, title }) =>
      $.evolve({ isBusy: false }).send(ToastProvider, failed(title, reason)),
    RequestedClose: ($) => $.emit(Events.Closed()),
  },
  view: (h, { deletesProfile, isBusy, note, reason }) => {
    const { hasProfile, username } = h.props;
    return ModalForm(h, {
      title: `Ban ${username}`,
      description: hasProfile
        ? "Their syncs are refused and the profile is off the site until you unban them."
        : "Their syncs are refused until you unban them.",
      submit: deletesProfile ? "Ban and delete" : "Ban",
      isDangerous: true,
      isBusy,
      onSubmit: () => Message.Submitted(),
      onClose: () => Message.RequestedClose(),
      children: [
        SelectField(h, {
          key: "reason",
          props: { label: "Reason", value: reason, items: REASONS },
          onEmit: {
            Picked: ({ value }) =>
              isReason(value)
                ? Message.PickedReason({ reason: value })
                : undefined,
          },
        }),
        TextField(h, {
          key: "note",
          label: "Note, only for you",
          value: note,
          onUpdate: (value) => Message.UpdatedNote({ note: value }),
        }),
        hasProfile &&
          SwitchField(h, {
            label: "Also delete the profile",
            hint: "For fake accounts. This can't be undone.",
            isOn: deletesProfile,
            onToggle: (isOn) =>
              Message.ToggledDeletesProfile({ deletesProfile: isOn }),
          }),
      ],
    });
  },
});
