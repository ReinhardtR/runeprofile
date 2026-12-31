import { Schema, Struct } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { messageOf } from "../api/api-error.ts";
import { ModalForm } from "../components/modal-form.ts";
import { Modal } from "../components/modal.ts";
import { failed } from "../components/toasts.ts";
import { ToggleField } from "../components/toggle-field.ts";
import { Account, Perk } from "./account.ts";
import { PERKS } from "./perks.ts";
import { SetPerk } from "./queries.ts";

const Message = UiSchema.TaggedEnum({
  ToggledPerk: { perk: Perk, isGranted: Schema.Boolean },
  ConfirmedRemoval: { perk: Perk },
  CancelledRemoval: {},
  Saved: {},
  Failed: { reason: Schema.String },
  RequestedClose: {},
});

const Events = UiSchema.TaggedEnum({ Closed: {} });

const save = (account: Account, perk: Perk, isGranted: boolean) =>
  SetPerk.make({ payload: { accountId: account.id, perk, isGranted } }).pipe(
    Command.match({
      onSuccess: () => Message.Saved(),
      onFailure: (failure) => Message.Failed({ reason: messageOf(failure) }),
    }),
  );

export const PerksDialog = Html.component({
  name: "PerksDialog",
  props: Schema.Struct({ account: Account }),
  model: Schema.Struct({ removing: Schema.NullOr(Perk) }),
  message: Message,
  events: Events,
}).make({
  init: () => ({ removing: null }),
  update: {
    ToggledPerk: ($, { isGranted, perk }) =>
      isGranted
        ? $.run(save($.props.account, perk, true))
        : $.set({ removing: perk }),
    ConfirmedRemoval: ($, { perk }) =>
      $.set({ removing: null }).run(save($.props.account, perk, false)),
    CancelledRemoval: () => ({ removing: null }),
    Saved: ($) => $.model,
    Failed: ($, { reason }) =>
      $.send(ToastProvider, failed("Could not change the perk", reason)),
    RequestedClose: ($) => $.emit(Events.Closed()),
  },
  view: (h, { removing }) => {
    const { perks, username } = h.props.account;
    return removing === null
      ? Modal(h, {
          title: `Perks of ${username}`,
          onClose: () => Message.RequestedClose(),
          children: Struct.keys(PERKS).map((perk) =>
            ToggleField(h, {
              ...PERKS[perk],
              isOn: perks.includes(perk),
              isDisabled: h.isRunning(SetPerk),
              onToggle: (isGranted) => Message.ToggledPerk({ perk, isGranted }),
            }),
          ),
        })
      : ModalForm(h, {
          title: `Remove ${PERKS[removing].label} from ${username}?`,
          submit: "Remove",
          isDangerous: true,
          isBusy: false,
          onSubmit: () => Message.ConfirmedRemoval({ perk: removing }),
          onClose: () => Message.CancelledRemoval(),
        });
  },
});
