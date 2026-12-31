import type { Html } from "effect/ui/html";

import type { ResendChannel } from "@runeprofile/contract/admin-rpc";

export const ChannelOption = <M>(
  h: Html.H<M>,
  options: {
    readonly channel: ResendChannel;
    readonly isPicked: boolean;
    readonly onPick: M;
  },
) => {
  const { channelId, channelName, guildName, via } = options.channel;
  return h.label
    .key(channelId)
    .class("row")
    .children(
      h.input
        .attrs({ type: "radio", name: "channel" })
        .checked(options.isPicked)
        .on("change", () => options.onPick),
      `${guildName ?? "Unknown server"} / #${channelName ?? "unknown-channel"}`,
      via.map((source) => h.span.key(source).class("badge").children(source)),
      h.span.class("mono").children(channelId),
    );
};
