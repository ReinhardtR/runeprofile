import type { Html } from "effect/ui/html";

import { boxClass } from "@runeprofile/ui/box";
import { Facts } from "@runeprofile/ui/facts";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { knownAs } from "../accounts/known-as.ts";
import { Person } from "../components/person.ts";
import { BlockClanButton, TakeBackButton } from "./actions.ts";
import type { ClanRun } from "./clan-owners-api.ts";
import { OwnerDecision } from "./owner-decision.ts";

/** Who runs a clan, and who else could. */
export const ClanRunView = <M>(h: Html.H<M>, clan: ClanRun) => {
  const { candidates, clanId, isGivenByTime, listedAt, name, owner } = clan;
  const { staff } = clan;
  const isBlocked = clan.blockedAt !== null;
  return [
    h.section
      .key("run")
      .class(boxClass, "flex flex-col gap-4")
      .children(
        h.h2
          .class("flex items-center gap-2 text-title")
          .children(
            "Who runs it",
            isBlocked && Tag(h, "Blocked", "danger").key("blocked"),
          ),
        Facts(h, [
          [
            "Owner",
            owner === null
              ? "Nobody"
              : h.span
                  .class("flex flex-wrap items-center gap-x-2")
                  .children(
                    Person(h, owner),
                    owner.claimedAt !== null &&
                      h.span
                        .key("since")
                        .class("text-muted-foreground")
                        .children("since ", TimeAgo(h, owner.claimedAt)),
                    isGivenByTime &&
                      Tag(h, "Went by itself", "mark").key("by itself"),
                    !owner.isGameOwner &&
                      Tag(h, "Not in the game anymore", "warning").key("gone"),
                  ),
          ],
          [
            "Staff",
            staff.length === 0
              ? "Nobody"
              : h.ul
                  .class("flex flex-wrap items-center gap-x-4 gap-y-1")
                  .children(
                    staff.map((player) =>
                      h.li.key(player.accountId).children(Person(h, player)),
                    ),
                  ),
          ],
          [
            "Member list",
            listedAt === null ? "Never sent" : TimeAgo(h, listedAt),
          ],
        ]),
        h.div.class("flex flex-wrap items-center gap-2").children(
          owner !== null &&
            TakeBackButton(h, {
              key: "take back",
              props: {
                clanName: name,
                ownerId: owner.accountId,
                username: knownAs(owner),
              },
            }),
          BlockClanButton(h, {
            key: "block",
            props: { clanId, clanName: name, isBlocked },
          }),
        ),
      ),
    ...candidates.map((candidate) =>
      h.section
        .key(`candidate ${candidate.accountId}`)
        .class(boxClass, "flex flex-col gap-4")
        .children(
          h.h2
            .class("text-title")
            .children(
              candidate.claim === null
                ? `${knownAs(candidate)} has the owner's rank too`
                : `${knownAs(candidate)} claims it`,
            ),
          OwnerDecision(h, {
            key: `decision ${candidate.accountId}`,
            props: candidate,
          }),
        ),
    ),
  ];
};
