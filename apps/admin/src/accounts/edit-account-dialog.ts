import { Record, Result, Schema, Struct } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { AccountChanges } from "@runeprofile/contract/admin-rpc";
import { placeholderUsername } from "@runeprofile/runescape/usernames";
import { linkClass } from "@runeprofile/ui/button";
import { ModalForm } from "@runeprofile/ui/modal-form";
import { TextField } from "@runeprofile/ui/text-field";
import { failed, succeeded } from "@runeprofile/ui/toasts";

import { whatFailed } from "../api/api-error.ts";
import { readFields } from "../components/read-fields.ts";
import { Account } from "./account.ts";
import { knownAs } from "./known-as.ts";
import { UpdateAccount } from "./queries.ts";

const LABELS = {
  username: "Username",
  clanName: "Clan name",
  clanRank: "Clan rank",
  clanIcon: "Clan icon",
  clanTitle: "Clan title",
  groupName: "Group name",
};
const FIELDS = Struct.keys(LABELS);

const Message = UiSchema.TaggedEnum({
  UpdatedField: { name: Schema.String, value: Schema.String },
  ClickedArchive: { archivedName: Schema.String },
  Submitted: {},
  Succeeded: { username: Schema.String },
  Failed: { title: Schema.String, reason: Schema.String },
  RequestedClose: {},
});

const Events = UiSchema.TaggedEnum({
  Closed: {},
  Renamed: { username: Schema.String },
});

const readChanges = Schema.decodeUnknownResult(AccountChanges);

export const EditAccountDialog = Html.component({
  name: "EditAccountDialog",
  props: Schema.Struct({ account: Account }),
  model: Schema.Struct({
    typed: Schema.Record(Schema.String, Schema.String),
    errors: Schema.Record(Schema.String, Schema.String),
    isBusy: Schema.Boolean,
  }),
  message: Message,
  restore: false,
  events: Events,
}).make({
  init: ($) => ({
    typed: Record.map(LABELS, (_, name) => `${$.props.account[name] ?? ""}`),
    errors: {},
    isBusy: false,
  }),
  update: {
    UpdatedField: ($, { name, value }) =>
      $.evolve({ typed: (typed) => ({ ...typed, [name]: value }) }),
    ClickedArchive: ($, { archivedName }) =>
      $.evolve({
        typed: { ...Record.map(LABELS, () => ""), username: archivedName },
      }),
    Submitted: ($) => {
      if ($.model.isBusy) return $.model;
      const { account } = $.props;
      const { errors, values } = readFields(
        AccountChanges.fields,
        $.model.typed,
      );
      if (!Record.isEmptyRecord(errors)) return $.evolve({ errors });
      const typed: AccountChanges = Result.getOrElse(
        readChanges(values),
        () => ({}),
      );
      const changes: AccountChanges = Struct.omit(
        typed,
        FIELDS.filter((name) => typed[name] === account[name]),
      );
      return Struct.keys(changes).length === 0
        ? $.emit(Events.Closed())
        : $.evolve({ errors, isBusy: true }).run(
            UpdateAccount.make({
              payload: { accountId: account.id, changes },
            }).pipe(
              Command.match({
                onSuccess: () =>
                  Message.Succeeded({
                    username: changes.username ?? account.username,
                  }),
                onFailure: (failure) =>
                  Message.Failed(
                    whatFailed(failure, {
                      failed: "Could not save this account",
                      unsure: "This account may be saved",
                    }),
                  ),
              }),
            ),
          );
    },
    Succeeded: ($, { username }) =>
      $.emit(
        username === $.props.account.username
          ? Events.Closed()
          : Events.Renamed({ username }),
      ).send(ToastProvider, succeeded(`Saved ${username}`)),
    Failed: ($, { reason, title }) =>
      $.evolve({ isBusy: false }).send(ToastProvider, failed(title, reason)),
    RequestedClose: ($) => $.emit(Events.Closed()),
  },
  view: (h, { errors, isBusy, typed }) =>
    ModalForm(h, {
      title: `Edit ${knownAs(h.props.account)}`,
      description:
        "Their next sync sets the name, clan and group back to what they are in the game.",
      submit: "Save",
      isBusy,
      onSubmit: () => Message.Submitted(),
      onClose: () => Message.RequestedClose(),
      children: [
        ...FIELDS.map((name) =>
          TextField(h, {
            key: name,
            label: LABELS[name],
            value: typed[name] ?? "",
            error: errors[name],
            onUpdate: (value) => Message.UpdatedField({ name, value }),
          }),
        ),
        h.div(
          h.button
            .class(linkClass)
            .attr("type", "button")
            .on("click", () =>
              Message.ClickedArchive({ archivedName: placeholderUsername() }),
            )
            .children("Archive"),
          h.span
            .class("text-muted-foreground")
            .children(" fills in a placeholder name and empties the rest."),
        ),
      ],
    }),
});
