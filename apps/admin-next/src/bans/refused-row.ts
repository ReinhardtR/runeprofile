import type { Html } from "effect/ui/html";

import { FAKE_SIGNS } from "@runeprofile/runescape";
import { plural } from "@runeprofile/ui/numbers";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { AccountIdText } from "../components/account-id.ts";
import { CopyName } from "../components/copy-name.ts";
import { Person } from "../components/person.ts";
import { Row } from "../components/row.ts";
import type { RefusedProfile } from "./bans-api.ts";
import { hiscoresText } from "./hiscores-text.ts";
import { RefusedActions } from "./refused-actions.ts";

/** Someone whose first sync can't be from the real game. */
export const RefusedRow = <M>(h: Html.H<M>, profile: RefusedProfile) => {
  const { accountId, days, isAllowed, sign, username } = profile;
  return Row(h, {
    key: accountId,
    title: [
      Person(h, { username }).key("who"),
      CopyName(h, { key: `refused ${accountId}`, player: { username } }),
      sign !== null && h.span.key("sign").children(FAKE_SIGNS[sign]),
      isAllowed && Tag(h, "Let in at the next sync", "success").key("allowed"),
    ],
    details: [
      days === 0
        ? h.span.key("unbanned").children("Unbanned by you")
        : h.span
            .key("days")
            .children(
              `Tried on ${plural(days, "day")}, last `,
              TimeAgo(h, profile.lastRefusedAt),
            ),
      days > 0 && h.span.key("hiscores").children(hiscoresText(profile)),
      AccountIdText(h, {
        key: `refused ${accountId}`,
        id: accountId,
        of: username,
      }).key("id"),
    ],
    actions: [
      RefusedActions(h, {
        key: `actions ${accountId}`,
        props: { accountId, username, isAllowed },
      }),
    ],
  });
};
