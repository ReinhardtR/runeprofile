import type { Html } from "effect/ui/html";

import type { BanReason } from "@runeprofile/runescape";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import type { Account } from "../accounts/account.ts";
import { knownAs } from "../accounts/known-as.ts";
import { UnbanButton } from "../bans/actions.ts";
import type { Ban } from "../bans/bans-api.ts";

const TITLES: Record<BanReason, string> = {
  private_server: "Banned for a private server",
  fake_data: "Banned for fake data",
  abuse: "Banned for abuse",
  other: "Banned",
};

/** Above everything else that can be done with who is banned. */
export const PlayerBan = <M>(
  h: Html.H<M>,
  options: {
    readonly account: Account;
    /** Not there yet, or it didn't load. */
    readonly ban: Ban | undefined;
  },
) => {
  const { account, ban } = options;
  return h.section
    .class(
      "flex flex-col gap-3 rounded-box border border-danger/30 bg-danger/10 p-box",
    )
    .children(
      h.div.class("flex flex-col gap-1").children(
        h.h2
          .class("text-title")
          .children(ban === undefined ? "Banned" : TITLES[ban.reason]),
        ban !== undefined &&
          ban.note !== null &&
          h.p.key("note").class("break-words").children(ban.note),
        h.p
          .key("when")
          .class("text-muted-foreground")
          .children(
            ban !== undefined && [
              ban.isAutomatic ? "Automatically, " : "By you, ",
              TimeAgo(h, ban.createdAt),
              ". ",
            ],
            "The profile is hidden.",
          ),
      ),
      UnbanButton(h, {
        key: "unban",
        props: {
          accountId: account.id,
          username: knownAs(account),
          hasProfile: true,
        },
      }),
    );
};
