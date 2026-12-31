import type { Html } from "effect/ui/html";

import { FAKE_SIGNS } from "@runeprofile/runescape";

import { toMinute } from "../api/timestamp.ts";
import { CopyButton } from "../components/copy-button.ts";
import type { RefusedProfile } from "./bans-api.ts";
import { RefusedActions } from "./refused-actions.ts";

const HEADINGS = ["Player", "Sign", "Hiscores", "Tried (UTC)", ""];

const hiscoresUrl = (username: string) =>
  `https://secure.runescape.com/m=hiscore_oldschool/hiscorepersonal?user1=${encodeURIComponent(username)}`;

export const RefusedTable = <M>(
  h: Html.H<M>,
  profiles: ReadonlyArray<RefusedProfile>,
) =>
  h.table.class("table").children(
    h.thead(h.tr(HEADINGS.map((heading) => h.th(heading)))),
    h.tbody(
      profiles.map((profile) => {
        const { accountId, days, sign, username } = profile;
        return h.tr.key(accountId).children(
          h.td(
            username,
            " ",
            CopyButton(h, {
              key: `refused-${accountId}`,
              props: { label: "Copy the ID", value: accountId },
            }),
          ),
          h.td(sign === null ? "Unbanned by you" : FAKE_SIGNS[sign]),
          h.td(
            days > 0 &&
              h.a
                .class("link")
                .attrs({
                  href: hiscoresUrl(username),
                  target: "_blank",
                  rel: "noopener noreferrer",
                })
                .children(
                  profile.isOnHiscores
                    ? "Known, with other XP"
                    : "Unknown name",
                ),
          ),
          h.td(
            days > 0 && `On ${days} ${days === 1 ? "day" : "days"}`,
            days > 0 &&
              h.div
                .class("hint")
                .children(`Last ${toMinute(profile.lastRefusedAt)}`),
          ),
          h.td(
            RefusedActions(h, {
              key: accountId,
              props: { accountId, username, isAllowed: profile.isAllowed },
            }),
          ),
        );
      }),
    ),
  );
