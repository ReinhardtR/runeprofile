import type { Html } from "effect/ui/html";

import { boxClass } from "@runeprofile/ui/box";
import { formatDate } from "@runeprofile/ui/dates";
import { Facts } from "@runeprofile/ui/facts";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import type { Account } from "../accounts/account.ts";
import { knownAs } from "../accounts/known-as.ts";
import { AccountIdText } from "../components/account-id.ts";

export const PlayerHistory = <M>(h: Html.H<M>, account: Account) => {
  const { accountType, bannedName, createdAt, groupName, id } = account;
  return h.section.class(boxClass, "flex flex-col items-start gap-4").children(
    h.h2.class("text-title").children("History with us"),
    Facts(h, [
      ["Joined", TimeAgo(h, createdAt, formatDate(createdAt))],
      ["Type", accountType.name],
      ["Group", groupName ?? "None"],
      // Or else `PlayerBan` says it, with all about it.
      ...(bannedName === null ? [["Banned", "No"] as const] : []),
      ["ID", AccountIdText(h, { key: id, id, of: knownAs(account) })],
    ]),
  );
};
