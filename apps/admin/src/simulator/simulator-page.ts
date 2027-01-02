import { Array, Schema } from "effect";
import { Base64 } from "effect/encoding";
import { AsyncResult } from "effect/reactivity";
import { Command, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Form, ToastProvider } from "effect/ui/kit";

import { accountTypeOf } from "@runeprofile/domain/account";
import { Activity, ActivityType } from "@runeprofile/domain/activity";
import { AccountTypes } from "@runeprofile/runescape";
import { boxClass } from "@runeprofile/ui/box";
import { buttonClass } from "@runeprofile/ui/button";
import { CloseIcon } from "@runeprofile/ui/icons";
import { Nothing } from "@runeprofile/ui/nothing";
import { SelectField } from "@runeprofile/ui/select-field";
import { TabLinks } from "@runeprofile/ui/tabs";
import { TextField } from "@runeprofile/ui/text-field";
import { failed, succeeded } from "@runeprofile/ui/toasts";

import { ActivityFields } from "../activities/activity-fields.ts";
import { TypedActivity, readTyped } from "../activities/activity-form.ts";
import { messageOf } from "../api/api-error.ts";
import { IconButton } from "../components/icon-button.ts";
import { Loaded } from "../components/loaded.ts";
import { Section } from "../components/section.ts";
import { AppRoute } from "../routes.ts";
import { FromAccount } from "./from-account.ts";
import { PRESETS } from "./presets.ts";
import {
  GetSimulatorDefaults,
  PreviewCard,
  SendSimulation,
} from "./queries.ts";
import { Format, SimulatedPlayer } from "./simulator-api.ts";

const TABS = [
  { tab: undefined, label: "From a player" },
  { tab: "manual", label: "By hand" },
  { tab: "presets", label: "One of each kind" },
] as const;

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
  activities: Schema.NonEmptyArray(Activity),
});

const Message = UiSchema.TaggedEnum({
  UpdatedChannel: { channelId: Schema.String },
  PickedFormat: { format: Format },
  UpdatedName: { rsn: Schema.String },
  PickedAccountType: { id: Schema.Int },
  PickedType: { type: ActivityType },
  UpdatedField: { name: Schema.String, value: Schema.String },
  Submitted: {},
  ClickedSendTyped: {},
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
  props: Schema.Struct({ route: AppRoute.subset(["DiscordPreview"]) }),
  model: Schema.Struct({
    /** Null until someone types another one than the default. */
    channelId: Schema.NullOr(Schema.String),
    format: Format,
    rsn: Schema.String,
    typeId: Schema.Int,
    typed: TypedActivity,
    errors: Schema.Record(Schema.String, Schema.String),
    preview: Schema.NullOr(Preview),
    isBusy: Schema.Boolean,
  }),
  message: Message,
  restore: (model) => ({ ...model, isBusy: false }),
  queries: {
    defaults: { query: GetSimulatorDefaults, args: () => ({}) },
    card: {
      query: PreviewCard,
      dropPrevious: true,
      args: ({ model: { preview } }) =>
        preview === null
          ? undefined
          : {
              payload: { ...preview.player, activities: preview.activities },
            },
    },
  },
}).make({
  init: () => ({
    channelId: null,
    format: "cards",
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
      case "ClickedSendTyped": {
        const { activity, errors } = readTyped($.model.typed);
        return activity === null
          ? $.evolve({ errors })
          : send(playerOf($.model), [activity]);
      }
      case "Submitted": {
        const { activity, errors } = readTyped($.model.typed);
        return activity === null
          ? $.evolve({ errors })
          : $.evolve({
              errors: {},
              preview: {
                label: "By hand",
                player: playerOf($.model),
                activities: [activity],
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
  head: () => [Head.title("Discord preview")],
  view: (h, model) => {
    const { errors, format, isBusy, preview, typed } = model;
    const { tab } = h.props.route.search;
    const { card, defaults } = h.queries;
    const player = playerOf(model);
    const isTooLong = !isPlayer(player);
    const fallback = AsyncResult.isSuccess(defaults)
      ? defaults.value.channelId
      : "";
    const channelId = model.channelId ?? fallback;
    const canSend = !isBusy && channelId.trim() !== "" && !isTooLong;
    return Section(h, {
      title: "Discord preview",
      count: null,
      hint: "See what we post for an activity, or post it in a channel of your own. Nothing is saved, and nobody else gets it.",
      actions: [],
      children: [
        h.div
          .class(
            "flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1.28fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-8",
          )
          .children(
            h.div.class("flex flex-col gap-4").children(
              h.div.class("grid gap-4 sm:grid-cols-2").children(
                TextField(h, {
                  key: "channel",
                  label: "Discord channel ID",
                  value: channelId,
                  onUpdate: (channelId) =>
                    Message.UpdatedChannel({ channelId }),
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
              TabLinks(h, {
                label: "What to post",
                tabs: TABS.map((one) => ({
                  label: one.label,
                  href: AppRoute.DiscordPreview.href({
                    search: { tab: one.tab },
                  }),
                  isOpen: one.tab === tab,
                })),
              }),
            ),
            h.section
              .class(
                boxClass,
                "flex flex-col gap-3 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start sticky top-16",
                preview === null && "max-lg:hidden",
              )
              .attr("aria-label", "Preview")
              .children(
                preview === null
                  ? Nothing(h, "Nothing to look at yet", {
                      hint: "Press Preview to see what we post.",
                    }).key("nothing")
                  : [
                      h.header
                        .key("title")
                        .class("flex items-center justify-between")
                        .children(
                          h.h2.class("text-title").children(preview.label),
                          IconButton(h, {
                            label: "Close the preview",
                            icon: CloseIcon,
                            onClick: () => Message.ClosedPreview(),
                          }),
                        ),
                      Loaded(h, card, (png) =>
                        h.img
                          .key("card")
                          .class("w-full rounded-control")
                          .attrs({
                            src: `data:image/png;base64,${Base64.encode(png)}`,
                            alt: `The card for ${preview.label}`,
                          }),
                      ),
                    ],
              ),
            h.div.class("flex min-w-0 flex-col gap-4").children(
              tab !== undefined &&
                h.div
                  .key("player")
                  .class("grid gap-4 sm:grid-cols-2")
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
              tab === undefined &&
                FromAccount(h, {
                  key: "account",
                  props: { canSend },
                  onEmit: {
                    Sent: ({ activities, player }) =>
                      Message.RequestedSend({ player, activities }),
                    Previewed: ({ activities, label, player }) =>
                      Message.RequestedPreview({
                        preview: { activities, label, player },
                      }),
                  },
                }),
              tab === "manual" &&
                Form(h, {
                  key: "manual",
                  onEmit: { Submitted: () => Message.Submitted() },
                  view: (form) =>
                    form.root(h.form.class("flex flex-col gap-4")).children(
                      ActivityFields(h, {
                        typed,
                        errors,
                        onPickType: (type) => Message.PickedType({ type }),
                        onUpdate: (name, value) =>
                          Message.UpdatedField({ name, value }),
                      }),
                      h.div.class("flex items-center gap-2").children(
                        h.button
                          .class(buttonClass({ variant: "primary" }))
                          .attr("type", "submit")
                          .disabled(isTooLong)
                          .children("Preview"),
                        h.button
                          .class(buttonClass())
                          .attr("type", "button")
                          .disabled(!canSend)
                          .on("click", Message.ClickedSendTyped())
                          .children("Send to Discord"),
                      ),
                    ),
                }),
              tab === "presets" &&
                h.div
                  .key("presets")
                  .class("flex flex-col items-start gap-4")
                  .children(
                    h.button
                      .class(buttonClass())
                      .attr("type", "button")
                      .disabled(!canSend)
                      .on(
                        "click",
                        Message.RequestedSend({
                          player,
                          activities: allPresets,
                        }),
                      )
                      .children(`Send all ${PRESETS.length}`),
                    h.ul.class("w-full").children(
                      PRESETS.map(({ activity, label }) =>
                        h.li
                          .key(label)
                          .attr("data-row", "")
                          .class(
                            "flex h-row items-center gap-2 border-t border-line px-3 hover:bg-muted/60",
                          )
                          .children(
                            h.span.class("grow").children(label),
                            h.button
                              .class(
                                buttonClass({
                                  size: "small",
                                }),
                              )
                              .attrs({
                                type: "button",
                                "aria-label": `Preview ${label}`,
                              })
                              .disabled(isTooLong)
                              .on(
                                "click",
                                Message.RequestedPreview({
                                  preview: {
                                    activities: [activity],
                                    label,
                                    player,
                                  },
                                }),
                              )
                              .children("Preview"),
                            h.button
                              .class(
                                buttonClass({
                                  variant: "ghost",
                                  size: "small",
                                }),
                              )
                              .attrs({
                                type: "button",
                                "aria-label": `Send ${label}`,
                              })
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
          ),
      ],
    });
  },
});
