import type { Html } from "effect/ui/html";

import { plural } from "@runeprofile/ui/numbers";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { ClanLink } from "../components/clan-link.ts";
import { Person } from "../components/person.ts";
import { Row } from "../components/row.ts";
import { BlockClanButton } from "./actions.ts";
import type { BlockedClan, Candidate } from "./clan-owners-api.ts";

export const BlockedClanRow = <M>(h: Html.H<M>, clan: BlockedClan) => {
  const { blockedAt, clanId, memberCount, name } = clan;
  return Row(h, {
    key: `blocked ${name}`,
    title: [ClanLink(h, name).key("clan")],
    details: [
      h.span.key("when").children("Blocked ", TimeAgo(h, blockedAt)),
      h.span.key("members").children(plural(memberCount, "member")),
    ],
    actions: [
      BlockClanButton(h, {
        key: `allow ${name}`,
        props: { clanId, clanName: name, isBlocked: true },
      }),
    ],
  });
};

/** Why this claim isn't one to decide on now. */
const whyOf = ({ claim, isGameOwner }: Candidate): string => {
  if (claim?.status === "denied") return "You turned this down.";
  return isGameOwner
    ? "You blocked the clan."
    : "They aren't in the clan with the owner's rank now.";
};

export const ClaimRow = <M>(h: Html.H<M>, candidate: Candidate) => {
  const { accountId, claim, clanName } = candidate;
  return Row(h, {
    key: `claim ${accountId} ${clanName}`,
    title: [
      Person(h, candidate).key("who"),
      h.span.key("what").children("claimed ", ClanLink(h, clanName)),
    ],
    details: [
      h.span.key("why").children(whyOf(candidate)),
      claim !== null &&
        h.span.key("when").children("From ", TimeAgo(h, claim.createdAt)),
    ],
    actions: [],
  });
};
