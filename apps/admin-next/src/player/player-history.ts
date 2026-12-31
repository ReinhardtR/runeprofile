import type { Html } from "effect/ui/html";

import { BAN_REASONS } from "@runeprofile/runescape";
import { boxClass } from "@runeprofile/ui/box";
import { CopyButton } from "@runeprofile/ui/copy-button";
import { formatDate } from "@runeprofile/ui/dates";
import { Facts } from "@runeprofile/ui/facts";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import type { Account } from "../accounts/account.ts";
import { knownAs } from "../accounts/known-as.ts";
import { UnbanButton } from "../bans/actions.ts";
import type { Ban } from "../bans/bans-api.ts";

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
      [
        "ID",
        h.span.class("flex items-center gap-1").children(
          h.code.class("truncate text-xs").attr("title", id).children(id),
          CopyButton(h, {
            key: "id",
            props: { label: "Copy the ID", value: id },
          }),
        ),
      ],
    ]),
    ban !== undefined &&
      UnbanButton(h, {
        key: "unban",
        props: { accountId: id, username: knownAs(account), hasProfile: true },
      }),
  );
};
