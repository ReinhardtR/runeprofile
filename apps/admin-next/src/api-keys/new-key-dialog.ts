import { Record, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { messageOf } from "../api/api-error.ts";
import { CopyButton } from "../components/copy-button.ts";
import { TextField } from "../components/fields.ts";
import { ModalForm } from "../components/modal-form.ts";
import { Modal } from "../components/modal.ts";
import { readFields } from "../components/read-fields.ts";
import { SelectField } from "../components/select-field.ts";
import { failed } from "../components/toasts.ts";
import { NewApiKey, Tier } from "./api-keys-api.ts";
import { CreateApiKey } from "./queries.ts";

const TIERS = Tier.literals.map((tier) => ({ value: tier, label: tier }));

const isTier = Schema.is(Tier);

const Message = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  PickedTier: { tier: Tier },
  Submitted: {},
  Created: { key: Schema.String },
  Failed: { reason: Schema.String },
  RequestedClose: {},
});

const Events = UiSchema.TaggedEnum({ Closed: {} });

export const NewKeyDialog = Html.component({
  name: "NewKeyDialog",
  model: Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    tier: Tier,
    error: Schema.NullOr(Schema.String),
    isBusy: Schema.Boolean,
    /** Nobody can ask for it again. */
    key: Schema.NullOr(Schema.String),
  }),
  message: Message,
  events: Events,
}).make({
  init: () => ({
    id: SecureRandom.uuidV4Unsafe(),
    name: "",
    tier: "standard",
    error: null,
    isBusy: false,
    key: null,
  }),
  update: {
    UpdatedName: ($, { name }) => $.evolve({ name }),
    PickedTier: ($, { tier }) => $.evolve({ tier }),
    Submitted: ($) => {
      const { id, isBusy, tier } = $.model;
      if (isBusy) return $.model;
      const name = $.model.name.trim();
      const { errors } = readFields({ name: NewApiKey.fields.name }, { name });
      return Record.isEmptyRecord(errors)
        ? $.evolve({ error: null, isBusy: true }).run(
            CreateApiKey.make({ payload: { id, name, tier } }).pipe(
              Command.match({
                onSuccess: ({ key }) => Message.Created({ key }),
                onFailure: (failure) =>
                  Message.Failed({ reason: messageOf(failure) }),
              }),
            ),
          )
        : $.evolve({ error: "A name has 1 to 100 characters." });
    },
    Created: ($, { key }) => $.evolve({ isBusy: false, key }),
    Failed: ($, { reason }) =>
      $.evolve({ isBusy: false }).send(
        ToastProvider,
        failed("Could not make a key", reason),
      ),
    RequestedClose: ($) => $.emit(Events.Closed()),
  },
  view: (h, { error, isBusy, key, name, tier }) =>
    key === null
      ? ModalForm(h, {
          title: "New API key",
          submit: "Create",
          isBusy,
          onSubmit: () => Message.Submitted(),
          onClose: () => Message.RequestedClose(),
          children: [
            TextField(h, {
              key: "name",
              label: "Name, like the app that uses it",
              value: name,
              error: error ?? undefined,
              onUpdate: (name) => Message.UpdatedName({ name }),
            }),
            SelectField(h, {
              key: "tier",
              props: { label: "Tier", value: tier, items: TIERS },
              onEmit: {
                Picked: ({ value }) =>
                  isTier(value)
                    ? Message.PickedTier({ tier: value })
                    : undefined,
              },
            }),
          ],
        })
      : Modal(h, {
          title: `The key of ${name}`,
          description: "Copy it now. It won't be shown again.",
          onClose: () => undefined,
          children: [
            h.div
              .class("row")
              .children(
                h.code.class("mono break-all").children(key),
                CopyButton(h, { props: { label: "Copy the key", value: key } }),
              ),
            h.div
              .class("row justify-end")
              .children(
                h.button
                  .class("button button-main")
                  .on("click", Message.RequestedClose())
                  .children("I have it"),
              ),
          ],
        }),
});
