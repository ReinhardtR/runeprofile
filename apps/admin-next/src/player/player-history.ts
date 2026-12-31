import type { Html } from "effect/ui/html";

import { BAN_REASONS } from "@runeprofile/runescape";
import { boxClass } from "@runeprofile/ui/box";
import { formatDate } from "@runeprofile/ui/dates";
import { Facts } from "@runeprofile/ui/facts";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import type { Account } from "../accounts/account.ts";
import { knownAs } from "../accounts/known-as.ts";
import { UnbanButton } from "../bans/actions.ts";
import type { Ban } from "../bans/bans-api.ts";
import { AccountIdText } from "../components/account-id.ts";

export const PlayerHistory = <M>(
  h: Html.H<M>,
  options: { readonly account: Account; readonly ban: Ban | undefined },
) => {
  const { account, ban } = options;
  const { id } = account;
  return h.section.class(boxClass, "flex flex-col items-start gap-4").children(
    h.h2.class("text-title").children("History with us"),
    Facts(h, [
      ["Joined", TimeAgo(h, account.createdAt, formatDate(account.createdAt))],
      ["Type", account.accountType.name],
      ["Group", account.groupName ?? "None"],
      [
        "Banned",
        ban === undefined
          ? account.bannedName === null
            ? "No"
            : "Yes"
          : h.span
              .class("text-danger")
              .children(
                `${BAN_REASONS[ban.reason]}, ${ban.isAutomatic ? "automatically" : "by you"}, `,
                TimeAgo(h, ban.createdAt),
              ),
      ],
      ...(ban?.note ? [["Note", ban.note] as const] : []),
      ["ID", AccountIdText(h, { key: id, id, of: knownAs(account) })],
    ]),
    ban !== undefined &&
      UnbanButton(h, {
        key: "unban",
        props: { accountId: id, username: knownAs(account), hasProfile: true },
      }),
  );
};
