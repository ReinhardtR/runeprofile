import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import {
  MAX_RESENT_ACTIVITIES,
  ResendResult,
} from "@runeprofile/contract/admin-rpc";
import { AccountId } from "@runeprofile/domain/account";
import { ModalForm } from "@runeprofile/ui/modal-form";
import { SwitchField } from "@runeprofile/ui/switch-field";
import { failed, succeeded } from "@runeprofile/ui/toasts";

import { whatFailed } from "../api/api-error.ts";
import { Loaded } from "../components/loaded.ts";
import { ChannelOption } from "./channel-option.ts";
import { ListResendChannels, ResendActivities } from "./queries.ts";
import { outcomeOf } from "./resend-outcome.ts";

const Message = UiSchema.TaggedEnum({
  PickedChannel: { channelId: Schema.String },
  ToggledFilters: { ignoreFilters: Schema.Boolean },
  Submitted: { channelId: Schema.String },
  Answered: { result: ResendResult },
  Failed: { title: Schema.String, reason: Schema.String },
  RequestedClose: {},
});

const Events = UiSchema.TaggedEnum({ Closed: {} });

export const ResendDialog = Html.component({
  name: "ResendDialog",
  props: Schema.Struct({
    accountId: AccountId,
    activityIds: Schema.Array(Schema.String),
  }),
  model: Schema.Struct({
    picked: Schema.NullOr(Schema.String),
    ignoreFilters: Schema.Boolean,
    isBusy: Schema.Boolean,
  }),
  message: Message,
  restore: false,
  events: Events,
  queries: {
    channels: {
      query: ListResendChannels,
      args: ({ props }) => ({ payload: { accountId: props.accountId } }),
    },
  },
}).make({
  init: () => ({ picked: null, ignoreFilters: false, isBusy: false }),
  update: {
    PickedChannel: ($, { channelId }) => $.evolve({ picked: channelId }),
    ToggledFilters: ($, { ignoreFilters }) => $.evolve({ ignoreFilters }),
    Submitted: ($, { channelId }) =>
      $.model.isBusy
        ? $.model
        : $.evolve({ isBusy: true }).run(
            ResendActivities.make({
              payload: {
                ...$.props,
                channelId,
                ignoreFilters: $.model.ignoreFilters,
              },
            }).pipe(
              Command.match({
                onSuccess: (result) => Message.Answered({ result }),
                onFailure: (failure) =>
                  Message.Failed(
                    whatFailed(failure, {
                      failed: "Could not send",
                      unsure: "It may have been sent",
                      look: "Look in the channel before you send it again.",
                    }),
                  ),
              }),
            ),
          ),
    Answered: ($, { result }) => {
      const { isSent, message } = outcomeOf(result, $.props.activityIds.length);
      return isSent
        ? $.emit(Events.Closed()).send(ToastProvider, succeeded(message))
        : $.evolve({ isBusy: false }).send(
            ToastProvider,
            failed("Not everything was sent", message),
          );
    },
    Failed: ($, { reason, title }) =>
      $.evolve({ isBusy: false }).send(ToastProvider, failed(title, reason)),
    RequestedClose: ($) => $.emit(Events.Closed()),
  },
  view: (h, { ignoreFilters, isBusy, picked }) => {
    const { channels } = h.queries;
    const { activityIds } = h.props;
    const only =
      AsyncResult.isSuccess(channels) && channels.value.length === 1
        ? channels.value[0]?.channelId
        : undefined;
    const channelId = picked ?? only;
    const isTooMany = activityIds.length > MAX_RESENT_ACTIVITIES;
    return ModalForm(h, {
      title: "Resend to Discord",
      description: `Posts the ${activityIds.length} you selected to a channel that watches this player or their clan, as a sync would.`,
      submit: "Send",
      isBusy,
      isDisabled: channelId === undefined || isTooMany,
      onSubmit: () => Message.Submitted({ channelId: channelId ?? "" }),
      onClose: () => Message.RequestedClose(),
      children: [
        isTooMany &&
          h.p
            .key("too-many")
            .class("text-danger")
            .children(
              `Select at most ${MAX_RESENT_ACTIVITIES} activities at a time.`,
            ),
        Loaded(h, channels, (channels) =>
          channels.length === 0
            ? h.p
                .class("text-muted-foreground")
                .children(
                  "No Discord channel watches this player or their clan.",
                )
            : h.fieldset
                .class("flex max-h-64 flex-col gap-2 overflow-y-auto")
                .children(
                  h.legend.class("mb-2 font-medium").children("Channel"),
                  channels.map((channel) =>
                    ChannelOption(h, {
                      channel,
                      isPicked: channel.channelId === channelId,
                      onPick: Message.PickedChannel({
                        channelId: channel.channelId,
                      }),
                    }),
                  ),
                ),
        ),
        SwitchField(h, {
          label: "Ignore the channel's filters",
          isOn: ignoreFilters,
          onToggle: (isOn) => Message.ToggledFilters({ ignoreFilters: isOn }),
        }),
      ],
    });
  },
});
