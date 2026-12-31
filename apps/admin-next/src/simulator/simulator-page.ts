import { Array, Record, Schema } from "effect";
import { Base64 } from "effect/encoding";
import { AsyncResult } from "effect/reactivity";
import { Command, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Form, ToastProvider } from "effect/ui/kit";

import { accountTypeOf } from "@runeprofile/domain/account";
import { Activity, ActivityType } from "@runeprofile/domain/activity";
import { AccountTypes } from "@runeprofile/runescape";

import { ActivityFields } from "../activities/activity-fields.ts";
import { TypedActivity, readTyped } from "../activities/activity-form.ts";
import { messageOf } from "../api/api-error.ts";
import { TextField } from "../components/fields.ts";
import { Loaded } from "../components/loaded.ts";
import { SelectField } from "../components/select-field.ts";
import { failed, succeeded } from "../components/toasts.ts";
import { FromAccount } from "./from-account.ts";
import { PRESETS } from "./presets.ts";
import {
  GetSimulatorDefaults,
  PreviewCard,
  SendSimulation,
} from "./queries.ts";
import { Format, SimulatedPlayer } from "./simulator-api.ts";

const Tab = Schema.Literals(["account", "manual", "presets"]);
type Tab = typeof Tab.Type;

const TABS: Record.ReadonlyRecord<Tab, string> = {
  account: "From an account",
  manual: "By hand",
  presets: "Presets",
};

const FORMATS = [
  { value: "cards", label: "Cards (images)" },
  { value: "embeds", label: "Embeds" },
];

const TYPES = AccountTypes.map(({ id, name }) => ({
  value: `${id}`,
  label: name,
}));

const Preview = Schema.Struct({
  label: Schema.String,
  player: SimulatedPlayer,
  activity: Activity,
});

const Message = UiSchema.TaggedEnum({
  UpdatedChannel: { channelId: Schema.String },
  PickedFormat: { format: Format },
  PickedTab: { tab: Tab },
  UpdatedName: { rsn: Schema.String },
  PickedAccountType: { id: Schema.Int },
  PickedType: { type: ActivityType },
  UpdatedField: { name: Schema.String, value: Schema.String },
  Submitted: {},
  ClickedPreviewTyped: {},
  RequestedSend: {
    player: SimulatedPlayer,
    activities: Schema.NonEmptyArray(Activity),
  },
  RequestedPreview: { preview: Preview },
  ClosedPreview: {},
  Sent: { count: Schema.Finite },
  Failed: { reason: Schema.String },
});

const isFormat = Schema.is(Format);
const isPlayer = Schema.is(SimulatedPlayer);
const allPresets = Array.map(PRESETS, ({ activity }) => activity);

const playerOf = (model: {
  readonly rsn: string;
  readonly typeId: number;
}) => ({
  rsn: model.rsn.trim() || "TestPlayer",
  accountType: accountTypeOf(model.typeId),
});

export const SimulatorPage = Html.component({
  name: "SimulatorPage",
  model: Schema.Struct({
    /** Null until someone types another one than the default. */
    channelId: Schema.NullOr(Schema.String),
    format: Format,
    tab: Tab,
    rsn: Schema.String,
    typeId: Schema.Int,
    typed: TypedActivity,
    errors: Schema.Record(Schema.String, Schema.String),
    preview: Schema.NullOr(Preview),
    isBusy: Schema.Boolean,
  }),
  message: Message,
  queries: {
    defaults: { query: GetSimulatorDefaults, args: () => ({}) },
    card: {
      query: PreviewCard,
      dropPrevious: true,
      args: ({ model: { preview } }) =>
        preview === null
          ? undefined
          : { payload: { ...preview.player, activity: preview.activity } },
    },
  },
}).make({
  init: () => ({
    channelId: null,
    format: "cards",
    tab: "account",
    rsn: "",
    typeId: 0,
    typed: { type: "level_up", data: {} },
    errors: {},
    preview: null,
    isBusy: false,
  }),
  update: ($, message) => {
    const { defaults } = $.queries;
    const channelId =
      $.model.channelId ??
      (AsyncResult.isSuccess(defaults) ? defaults.value.channelId : "");
    const send = (
      player: SimulatedPlayer,
      activities: Array.NonEmptyReadonlyArray<Activity>,
    ) =>
      $.model.isBusy || channelId.trim() === "" || !isPlayer(player)
        ? $.model
        : $.evolve({ isBusy: true, errors: {} }).run(
            SendSimulation.make({
              payload: {
                rsn: player.rsn,
                accountType: player.accountType,
                activities,
                channelId: channelId.trim(),
                format: $.model.format,
              },
            }).pipe(
              Command.match({
                onSuccess: ({ sent }) => Message.Sent({ count: sent }),
                onFailure: (failure) =>
                  Message.Failed({ reason: messageOf(failure) }),
              }),
            ),
          );
    switch (message._tag) {
      case "UpdatedChannel":
        return $.evolve({ channelId: message.channelId });
      case "PickedFormat":
        return $.evolve({ format: message.format });
      case "PickedTab":
        return $.evolve({ tab: message.tab });
      case "UpdatedName":
        return $.evolve({ rsn: message.rsn });
      case "PickedAccountType":
        return $.evolve({ typeId: message.id });
      case "PickedType":
        return $.evolve({
          typed: { type: message.type, data: {} },
          errors: {},
        });
      case "UpdatedField":
        return $.evolve({
          typed: ({ data, type }) => ({
            type,
            data: { ...data, [message.name]: message.value },
          }),
        });
      case "Submitted": {
        const { activity, errors } = readTyped($.model.typed);
        return activity === null
          ? $.evolve({ errors })
          : send(playerOf($.model), [activity]);
      }
      case "ClickedPreviewTyped": {
        const { activity, errors } = readTyped($.model.typed);
        return activity === null
          ? $.evolve({ errors })
          : $.evolve({
              errors: {},
              preview: {
                label: "By hand",
                player: playerOf($.model),
                activity,
              },
            });
      }
      case "RequestedSend":
        return send(message.player, message.activities);
      case "RequestedPreview":
        return $.evolve({ preview: message.preview });
      case "ClosedPreview":
        return $.evolve({ preview: null });
      case "Sent":
        return $.evolve({ isBusy: false }).send(
          ToastProvider,
          succeeded(`Sent ${message.count} to Discord`),
        );
      case "Failed":
        return $.evolve({ isBusy: false }).send(
          ToastProvider,
          failed("Could not send", message.reason),
        );
    }
  },
  head: () => [Head.title("Discord simulator")],
  view: (h, model) => {
    const { errors, format, isBusy, preview, tab, typed } = model;
    const { card, defaults } = h.queries;
    const player = playerOf(model);
    const isTooLong = !isPlayer(player);
    const fallback = AsyncResult.isSuccess(defaults)
      ? defaults.value.channelId
      : "";
    const channelId = model.channelId ?? fallback;
    const canSend = !isBusy && channelId.trim() !== "" && !isTooLong;
    return h.section.class("stack").children(
      h.h1.class("title").children("Discord simulator"),
      h.div.class("card grid grid-cols-2 gap-4").children(
        TextField(h, {
          key: "channel",
          label: "Discord channel ID",
          value: channelId,
          onUpdate: (channelId) => Message.UpdatedChannel({ channelId }),
        }),
        SelectField(h, {
          key: "format",
          props: { label: "Message", value: format, items: FORMATS },
          onEmit: {
            Picked: ({ value }) =>
              isFormat(value)
                ? Message.PickedFormat({ format: value })
                : undefined,
          },
        }),
      ),
      h.div.class("tabs").children(
        Record.toEntries(TABS).map(([value, label]) =>
          h.button
            .key(value)
            .class("tab")
            .attr("aria-current", value === tab ? "true" : undefined)
            .on("click", Message.PickedTab({ tab: value }))
            .children(label),
        ),
      ),
      tab !== "account" &&
        h.div
          .key("player")
          .class("grid grid-cols-2 gap-4")
          .children(
            TextField(h, {
              key: "rsn",
              label: "Player, or else TestPlayer",
              value: model.rsn,
              error: isTooLong ? "At most 12 characters." : undefined,
              onUpdate: (rsn) => Message.UpdatedName({ rsn }),
            }),
            SelectField(h, {
              key: "account-type",
              props: {
                label: "Account type",
                value: `${model.typeId}`,
                items: TYPES,
              },
              onEmit: {
                Picked: ({ value }) =>
                  Message.PickedAccountType({ id: Number(value) }),
              },
            }),
          ),
      tab === "account" &&
        FromAccount(h, {
          key: "account",
          props: { canSend },
          onEmit: {
            Sent: ({ activities, player }) =>
              Message.RequestedSend({ player, activities }),
            Previewed: ({ activity, label, player }) =>
              Message.RequestedPreview({
                preview: { activity, label, player },
              }),
          },
        }),
      tab === "manual" &&
        Form(h, {
          key: "manual",
          onEmit: { Submitted: () => Message.Submitted() },
          view: (form) =>
            form.root(h.form.class("stack")).children(
              ActivityFields(h, {
                typed,
                errors,
                onPickType: (type) => Message.PickedType({ type }),
                onUpdate: (name, value) =>
                  Message.UpdatedField({ name, value }),
              }),
              h.div
                .class("row")
                .children(
                  h.button
                    .class("button button-main")
                    .attr("type", "submit")
                    .disabled(!canSend)
                    .children("Send to Discord"),
                  h.button
                    .class("button")
                    .attr("type", "button")
                    .disabled(isTooLong)
                    .on("click", Message.ClickedPreviewTyped())
                    .children("Preview"),
                ),
            ),
        }),
      tab === "presets" &&
        h.div
          .key("presets")
          .class("stack")
          .children(
            h.div.class("row").children(
              h.button
                .class("button button-main")
                .disabled(!canSend)
                .on(
                  "click",
                  Message.RequestedSend({ player, activities: allPresets }),
                )
                .children(`Send all ${PRESETS.length}`),
            ),
            h.ul.class("grid grid-cols-2 gap-2").children(
              PRESETS.map(({ activity, label }) =>
                h.li
                  .key(label)
                  .class("row justify-between")
                  .children(
                    label,
                    h.span.class("row").children(
                      h.button
                        .class("button")
                        .attr("aria-label", `Preview ${label}`)
                        .disabled(isTooLong)
                        .on(
                          "click",
                          Message.RequestedPreview({
                            preview: { activity, label, player },
                          }),
                        )
                        .children("Preview"),
                      h.button
                        .class("button")
                        .attr("aria-label", `Send ${label}`)
                        .disabled(!canSend)
                        .on(
                          "click",
                          Message.RequestedSend({
                            player,
                            activities: [activity],
                          }),
                        )
                        .children("Send"),
                    ),
                  ),
              ),
            ),
          ),
      preview !== null &&
        h.div
          .key("preview")
          .class("card stack")
          .children(
            h.div
              .class("row justify-between")
              .children(
                h.strong(`Card: ${preview.label}`),
                h.button
                  .class("link")
                  .on("click", Message.ClosedPreview())
                  .children("Close"),
              ),
            Loaded(h, card, (png) =>
              h.img.class("w-full max-w-2xl rounded").attrs({
                src: `data:image/png;base64,${Base64.encode(png)}`,
                alt: `The card for ${preview.label}`,
              }),
            ),
          ),
    );
  },
});
