import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";

import type { ClanOwnerCheck } from "@runeprofile/contract/admin-rpc";
import { ENOUGH_MEMBERS } from "@runeprofile/domain/clan-claims";
import { Facts } from "@runeprofile/ui/facts";
import { Note } from "@runeprofile/ui/note";
import { plural } from "@runeprofile/ui/numbers";
import { Tag, type TagColor } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { knownAs } from "../accounts/known-as.ts";
import { ClanLink } from "../components/clan-link.ts";
import { CopyName } from "../components/copy-name.ts";
import { DECISIONS } from "../components/decisions.ts";
import { problemOf } from "../components/loaded.ts";
import { Person } from "../components/person.ts";
import { DenyClaimButton, MakeOwnerButton } from "./actions.ts";
import { Candidate } from "./clan-owners-api.ts";
import { CheckClanOwner } from "./queries.ts";

type Fact = readonly [label: string, text: string, color: TagColor];

const evidenceOf = (check: ClanOwnerCheck): ReadonlyArray<Fact> => {
  const { agree, disagree, isKnownPlayer, otherOwners } = check;
  return [
    [
      "Agree",
      agree >= ENOUGH_MEMBERS
        ? plural(agree, "member")
        : `${plural(agree, "member")}, ${ENOUGH_MEMBERS} is enough`,
      agree >= ENOUGH_MEMBERS ? "success" : "warning",
    ],
    [
      "Disagree",
      disagree === 0 ? "Nobody" : plural(disagree, "member"),
      disagree === 0 ? "success" : "danger",
    ],
    [
      "Same rank",
      otherOwners.length === 0 ? "Nobody else" : otherOwners.join(", "),
      otherOwners.length === 0 ? "success" : "danger",
    ],
    [
      "Profile",
      isKnownPlayer ? "Over a month old" : "New, or a new name",
      isKnownPlayer ? "success" : "warning",
    ],
  ];
};

/** What speaks for and against someone owning a clan, and the choice. */
export const OwnerDecision = Html.component({
  name: "OwnerDecision",
  props: Candidate,
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    check: {
      query: CheckClanOwner,
      args: ({ props: { accountId, clanName, isGameOwner } }) =>
        isGameOwner ? { payload: { accountId, clanName } } : undefined,
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const candidate = h.props;
    const { claim, clanName, isGameOwner, owner, owns } = candidate;
    const { check } = h.queries;
    const username = knownAs(candidate);
    const problem = problemOf(check);
    const found =
      isGameOwner && AsyncResult.isSuccess(check) ? check.value : null;
    const canHaveIt = found !== null && !candidate.isClanBlocked;
    return h.div.class("flex flex-col gap-4").children(
      Facts(h, [
        [
          "Who",
          h.span
            .class("flex flex-wrap items-center gap-x-2")
            .children(
              Person(h, candidate),
              CopyName(h, { key: "candidate", player: candidate }),
              h.span
                .class("text-muted-foreground")
                .children("synced ", TimeAgo(h, candidate.updatedAt)),
            ),
        ],
        [
          "Clan",
          h.span.children(
            ClanLink(h, clanName),
            `, ${plural(candidate.memberCount, "member")}`,
          ),
        ],
        ["Owner now", owner === null ? "Nobody" : Person(h, owner)],
        ...(found === null ? [] : evidenceOf(found)).map(
          ([label, text, color]) => [label, Tag(h, text, color)] as const,
        ),
      ]),
      !isGameOwner &&
        Note(h, {
          variant: "info",
          children:
            candidate.bannedName === null
              ? `${username} isn't in the clan with the owner's rank now, so they can't get it.`
              : `${username} is banned, so they can't get it.`,
        }).key("no-rank"),
      found !== null &&
        found.renamedFrom !== null &&
        Note(h, {
          variant: "info",
          children: `This looks like the new name of ${found.renamedFrom}, which ${username} owns: they joined both on the same day.`,
        }).key("renamed"),
      found !== null &&
        found.renamedFrom === null &&
        owns !== null &&
        Note(h, {
          variant: "warning",
          children: `${username} owns ${owns} now.`,
        }).key("owns"),
      problem !== null &&
        h.p
          .key("problem")
          .class("text-danger")
          .attr("role", "alert")
          .children(`Could not check who members name. ${problem}`),
      h.div
        .class("flex flex-wrap items-center gap-2")
        .attr(DECISIONS, "")
        .children(
          canHaveIt &&
            MakeOwnerButton(h, {
              key: "give",
              props: { candidate, evidence: found },
            }),
          claim?.status === "pending" &&
            DenyClaimButton(h, {
              key: "deny",
              props: { candidate, createdAt: claim.createdAt },
            }),
          claim?.status === "denied" &&
            Tag(h, "You turned them down", "plain").key("denied"),
        ),
    );
  },
});
