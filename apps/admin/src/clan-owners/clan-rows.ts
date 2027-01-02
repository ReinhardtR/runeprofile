import type { Html } from "effect/ui/html";

import { plural } from "@runeprofile/ui/numbers";
import { Tag } from "@runeprofile/ui/tag";
import { TimeAgo } from "@runeprofile/ui/time-ago";

import { knownAs } from "../accounts/known-as.ts";
import { ClanLink } from "../components/clan-link.ts";
import { Person } from "../components/person.ts";
import { Row } from "../components/row.ts";
import {
  BlockClanButton,
  GiveNameBackButton,
  TakeBackButton,
} from "./actions.ts";
import type {
  BlockedClan,
  Candidate,
  GivenClan,
  NamelessClan,
} from "./clan-owners-api.ts";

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

export const GivenClanRow = <M>(h: Html.H<M>, clan: GivenClan) => {
  const { clanId, givenAt, memberCount, name, owner } = clan;
  return Row(h, {
    key: `given ${clanId}`,
    title: [
      ClanLink(h, name).key("clan"),
      h.span.key("to").class("text-muted-foreground").children("went to"),
      Person(h, owner).key("who"),
    ],
    details: [
      TimeAgo(h, givenAt).key("when"),
      h.span.key("members").children(plural(memberCount, "member")),
    ],
    actions: [
      TakeBackButton(h, {
        key: `take back ${clanId}`,
        props: {
          clanName: name,
          ownerId: owner.accountId,
          username: knownAs(owner),
        },
      }),
    ],
  });
};

export const NamelessClanRow = <M>(h: Html.H<M>, clan: NamelessClan) => {
  const { clanId, isBlocked, isNameFree, lostAt, name, owner } = clan;
  return Row(h, {
    key: `nameless ${clanId}`,
    title: [
      h.span.key("name").children(name),
      h.span
        .key("of")
        .class("text-muted-foreground")
        .children(owner === null ? "without an owner" : "of"),
      owner !== null && Person(h, owner).key("who"),
      isBlocked && Tag(h, "Blocked", "danger").key("blocked"),
    ],
    details: [
      h.span.key("when").children("Lost its name ", TimeAgo(h, lostAt)),
      !isNameFree &&
        h.span
          .key("other")
          .children(
            "Another clan is called ",
            ClanLink(h, name).class("text-link"),
            " now",
          ),
    ],
    actions: [
      isNameFree &&
        GiveNameBackButton(h, {
          key: `give back ${clanId}`,
          props: {
            clanId,
            clanName: name,
            ownerName: owner && knownAs(owner),
          },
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
