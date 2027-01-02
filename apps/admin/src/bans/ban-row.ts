import type { Html } from "effect/ui/html";

import { BAN_REASONS } from "@runeprofile/runescape";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { AccountIdText } from "../components/account-id.ts";
import { CopyName } from "../components/copy-name.ts";
import { Person } from "../components/person.ts";
import { Row } from "../components/row.ts";
import { UnbanButton } from "./actions.ts";
import type { Ban } from "./bans-api.ts";

export const BanRow = <M>(h: Html.H<M>, ban: Ban) => {
  const { accountId, hiddenAs, note, username } = ban;
  const hasProfile = hiddenAs !== null;
  const player = { username: hiddenAs ?? username, bannedName: username };
  return Row(h, {
    key: accountId,
    title: [
      Person(h, player).key("who"),
      CopyName(h, { key: `ban ${accountId}`, player }),
      Tag(h, BAN_REASONS[ban.reason], "danger").key("reason"),
      note !== null && h.span.key("note").children(note),
    ],
    details: [
      h.span
        .key("when")
        .children(
          ban.isAutomatic ? "Banned automatically " : "Banned by you ",
          TimeAgo(h, ban.createdAt),
          hasProfile ? ", the profile is hidden" : ", there is no profile",
        ),
      !hasProfile &&
        AccountIdText(h, {
          key: `ban ${accountId}`,
          id: accountId,
          of: username,
        }).key("id"),
    ],
    actions: [
      UnbanButton(h, {
        key: `unban ${accountId}`,
        props: { accountId, username, hasProfile },
      }),
    ],
  });
};
