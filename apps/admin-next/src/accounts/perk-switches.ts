import { Schema, Struct } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { SwitchField } from "@runeprofile/ui/switch-field";
import { failed, succeeded } from "@runeprofile/ui/toasts";

import { messageOf } from "../api/api-error.ts";
import { Account, Perk } from "./account.ts";
import { knownAs } from "./known-as.ts";
import { PERKS } from "./perks.ts";
import { SetPerk } from "./queries.ts";

const Message = UiSchema.TaggedEnum({
  Toggled: { perk: Perk, isGranted: Schema.Boolean },
  Saved: { perk: Perk, isGranted: Schema.Boolean },
  Failed: { reason: Schema.String },
});

/** What someone has because you gave it, and not for paying. */
export const PerkSwitches = Html.component({
  name: "PerkSwitches",
  props: Schema.Struct({ account: Account }),
  model: Schema.Null,
  message: Message,
}).make({
  init: () => null,
  update: {
    Toggled: ($, { isGranted, perk }) =>
      $.run(
        SetPerk.make({
          payload: { accountId: $.props.account.id, perk, isGranted },
        }).pipe(
          Command.match({
            onSuccess: () => Message.Saved({ perk, isGranted }),
            onFailure: (failure) =>
              Message.Failed({ reason: messageOf(failure) }),
          }),
        ),
      ),
    Saved: ($, { isGranted, perk }) => {
      const username = knownAs($.props.account);
      const { label } = PERKS[perk];
      return $.send(
        ToastProvider,
        succeeded(
          isGranted
            ? `${username} has ${label} now`
            : `${username} doesn't have ${label} anymore`,
        ),
      );
    },
    Failed: ($, { reason }) =>
      $.send(ToastProvider, failed("Could not change the perk", reason)),
  },
  view: (h) =>
    h.div.class("flex flex-col gap-3").children(
      Struct.keys(PERKS).map((perk) =>
        SwitchField(h, {
          ...PERKS[perk],
          isOn: h.props.account.perks.includes(perk),
          isDisabled: h.isRunning(SetPerk),
          onToggle: (isGranted) => Message.Toggled({ perk, isGranted }),
        }),
      ),
    ),
});
