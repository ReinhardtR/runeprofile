import type { Html } from "effect/ui/html";

import { FAKE_SIGNS } from "@runeprofile/runescape";
import { boxClass } from "@runeprofile/ui/box";
import { Facts } from "@runeprofile/ui/facts";
import { plural } from "@runeprofile/ui/numbers";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { AccountIdText } from "../components/account-id.ts";
import { CopyName } from "../components/copy-name.ts";
import { DECISIONS } from "../components/decisions.ts";
import { HiscoresLink } from "../components/hiscores-link.ts";
import { Person } from "../components/person.ts";
import type { RefusedProfile } from "./bans-api.ts";
import { hiscoresText } from "./hiscores-text.ts";
import { RefusedActions } from "./refused-actions.ts";

/** What speaks against someone whose first sync can't be from the real game. */
export const RefusedView = <M>(h: Html.H<M>, profile: RefusedProfile) => {
  const { accountId, days, isAllowed, isOnHiscores, sign, username } = profile;
  return h.div.class("flex flex-col gap-4").children(
    h.p
      .class("text-muted-foreground")
      .children(
        "They have no profile yet. They get one by themselves once they sync normal data. Whoever keeps trying for a week with a name the hiscores don't know gets banned.",
      ),
    h.section.class(boxClass, "flex flex-col items-start gap-3").children(
      h.div
        .class("flex items-center gap-1")
        .children(
          Person(h, { username }),
          CopyName(h, { key: `refused ${accountId}`, player: { username } }),
        ),
      Facts(h, [
        ["Refused for", sign === null ? "Unknown" : FAKE_SIGNS[sign]],
        [
          "Tried",
          h.span.children(
            `On ${plural(days, "day")}, last `,
            TimeAgo(h, profile.lastRefusedAt),
          ),
        ],
        [
          "Hiscores",
          Tag(h, hiscoresText(profile), isOnHiscores ? "warning" : "danger"),
        ],
        [
          "ID",
          AccountIdText(h, {
            key: `refused ${accountId}`,
            id: accountId,
            of: username,
          }),
        ],
      ]),
    ),
    h.div
      .class("flex flex-wrap items-center gap-2")
      .attr(DECISIONS, "")
      .children(
        RefusedActions(h, {
          key: `actions ${accountId}`,
          props: { accountId, username, isAllowed },
        }),
        h.span.class("ml-auto").children(HiscoresLink(h, username)),
      ),
  );
};
