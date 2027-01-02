import type { Html } from "effect/ui/html";

import type { ResendChannel } from "@runeprofile/contract/admin-rpc";
import { Tag } from "@runeprofile/ui/tag";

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
    .class("flex items-center gap-2")
    .children(
      h.input
        .attrs({ type: "radio", name: "channel" })
        .checked(options.isPicked)
        .on("change", () => options.onPick),
      `${guildName ?? "Unknown server"} / #${channelName ?? "unknown-channel"}`,
      via.map((source) => Tag(h, source).key(source)),
      h.span.class("ml-auto text-xs text-muted-foreground").children(channelId),
    );
};
