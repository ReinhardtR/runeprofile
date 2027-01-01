import { Record, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { AccountId } from "@runeprofile/domain/account";
import { ActivityType } from "@runeprofile/domain/activity";
import { ModalForm } from "@runeprofile/ui/modal-form";
import { TextField } from "@runeprofile/ui/text-field";
import { failed, succeeded } from "@runeprofile/ui/toasts";

import { type Failure, messageOf } from "../api/api-error.ts";
import { ActivityFields } from "./activity-fields.ts";
import { ActivityForm, readForm } from "./activity-form.ts";
import { CreateActivity, UpdateActivity } from "./queries.ts";

const Message = UiSchema.TaggedEnum({
  PickedType: { type: ActivityType },
  UpdatedDate: { date: Schema.String },
  UpdatedTime: { time: Schema.String },
  UpdatedField: { name: Schema.String, value: Schema.String },
  Submitted: {},
  Succeeded: {},
  Failed: { reason: Schema.String },
  RequestedClose: {},
});

const Events = UiSchema.TaggedEnum({ Closed: {} });

const outcome = Command.match({
  onSuccess: () => Message.Succeeded(),
  onFailure: (failure: Failure) =>
    Message.Failed({ reason: messageOf(failure) }),
});

export const ActivityDialog = Html.component({
  name: "ActivityDialog",
  props: Schema.Struct({
    accountId: AccountId,
    /** A new id for a new activity. */
    id: Schema.String,
    isNew: Schema.Boolean,
    form: ActivityForm,
  }),
  model: Schema.Struct({
    form: ActivityForm,
    errors: Schema.Record(Schema.String, Schema.String),
    isBusy: Schema.Boolean,
  }),
  message: Message,
  restore: false,
  events: Events,
}).make({
  init: ($) => ({ form: $.props.form, errors: {}, isBusy: false }),
  update: {
    PickedType: ($, { type }) =>
      $.evolve({ form: (form) => ({ ...form, type, data: {} }), errors: {} }),
    UpdatedDate: ($, { date }) =>
      $.evolve({ form: (form) => ({ ...form, date }) }),
    UpdatedTime: ($, { time }) =>
      $.evolve({ form: (form) => ({ ...form, time }) }),
    UpdatedField: ($, { name, value }) =>
      $.evolve({
        form: (form) => ({ ...form, data: { ...form.data, [name]: value } }),
      }),
    Submitted: ($) => {
      if ($.model.isBusy) return $.model;
      const { activity, createdAt, errors } = readForm($.model.form);
      if (activity === null || !Record.isEmptyRecord(errors)) {
        return $.evolve({ errors });
      }
      const { accountId, id, isNew } = $.props;
      const payload = { accountId, id, activity, createdAt };
      return $.evolve({ errors, isBusy: true }).run(
        isNew
          ? CreateActivity.make({ payload }).pipe(outcome)
          : UpdateActivity.make({ payload }).pipe(outcome),
      );
    },
    Succeeded: ($) =>
      $.emit(Events.Closed()).send(
        ToastProvider,
        succeeded("Saved the activity"),
      ),
    Failed: ($, { reason }) =>
      $.evolve({ isBusy: false }).send(
        ToastProvider,
        failed("Could not save the activity", reason),
      ),
    RequestedClose: ($) => $.emit(Events.Closed()),
  },
  view: (h, { errors, form, isBusy }) =>
    ModalForm(h, {
      title: h.props.isNew ? "Add an activity" : "Edit the activity",
      submit: "Save",
      isBusy,
      onSubmit: () => Message.Submitted(),
      onClose: () => Message.RequestedClose(),
      children: [
        h.div.class("grid grid-cols-2 gap-4").children(
          TextField(h, {
            key: "date",
            label: "Date (UTC)",
            type: "date",
            value: form.date,
            error: errors["createdAt"],
            onUpdate: (date) => Message.UpdatedDate({ date }),
          }),
          TextField(h, {
            key: "time",
            label: "Time (UTC)",
            type: "time",
            value: form.time,
            onUpdate: (time) => Message.UpdatedTime({ time }),
          }),
        ),
        ActivityFields(h, {
          typed: form,
          errors,
          onPickType: (type) => Message.PickedType({ type }),
          onUpdate: (name, value) => Message.UpdatedField({ name, value }),
        }),
      ],
    }),
});
