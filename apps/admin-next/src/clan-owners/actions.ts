import { Schema } from "effect";

import {
  ClanBlock,
  ClanOwnerCheck,
  ClanTakeover,
} from "@runeprofile/contract/admin-rpc";
import { isProven } from "@runeprofile/domain/clan-claims";

import { knownAs } from "../accounts/known-as.ts";
import { Timestamp } from "../api/timestamp.ts";
import { actionButton } from "../components/action-button.ts";
import { Candidate } from "./clan-owners-api.ts";
import {
  DenyClanClaim,
  GiveClan,
  SetClanBlocked,
  TakeClanBack,
} from "./queries.ts";

const nameOf = ({ candidate }: { readonly candidate: Candidate }) =>
  knownAs(candidate);

export const MakeOwnerButton = actionButton({
  name: "MakeOwnerButton",
  props: Schema.Struct({ candidate: Candidate, evidence: ClanOwnerCheck }),
  variant: ({ evidence }) => (isProven(evidence) ? "primary" : "secondary"),
  label: (props) => `Make ${nameOf(props)} the owner`,
  ask: (props) => {
    const { clanName, owner, owns } = props.candidate;
    const { renamedFrom } = props.evidence;
    const username = nameOf(props);
    const effects = [
      owner !== null &&
        `${knownAs(owner)} loses the clan. Its staff stays, so take it back first if ${knownAs(owner)} picked the wrong people.`,
      renamedFrom !== null &&
        `${renamedFrom} gets this name, and keeps its page and staff.`,
      renamedFrom === null &&
        owns !== null &&
        `${username} loses ${owns}, as someone can own one clan.`,
    ].filter((effect) => effect !== false);
    return {
      title: `Make ${username} the owner of ${clanName}?`,
      description: [
        ...effects,
        `${username} can change its page, pick staff and update the ranks of members.`,
      ].join(" "),
      isDangerous: !isProven(props.evidence),
    };
  },
  run: ({ candidate: { accountId, clanName, owner }, evidence }) =>
    GiveClan.make({
      payload: {
        accountId,
        clanName,
        ownerId: owner?.accountId ?? null,
        evidence,
      },
    }),
  done: (props) => `${nameOf(props)} owns ${props.candidate.clanName} now`,
});

export const DenyClaimButton = actionButton({
  name: "DenyClaimButton",
  props: Schema.Struct({
    candidate: Candidate,
    createdAt: Timestamp,
  }),
  label: () => "Turn down",
  fullLabel: (props) =>
    `Turn down the claim of ${nameOf(props)} on ${props.candidate.clanName}`,
  run: ({ candidate: { accountId, clanName }, createdAt }) =>
    DenyClanClaim.make({ payload: { accountId, clanName, createdAt } }),
  done: (props) =>
    `Turned down. ${nameOf(props)} can't claim ${props.candidate.clanName} again`,
});

export const TakeBackButton = actionButton({
  name: "TakeBackButton",
  props: Schema.Struct({ ...ClanTakeover.fields, username: Schema.String }),
  variant: "danger",
  label: () => "Take it back",
  fullLabel: ({ clanName, username }) =>
    `Take ${clanName} back from ${username}`,
  ask: ({ clanName, username }) => ({
    title: `Take ${clanName} back from ${username}?`,
    description: `${username} can't claim it again. The staff goes, and so does the list of members that the clan sent from the game. Its page stays until you take it down.`,
    isDangerous: true,
  }),
  run: ({ clanName, ownerId }) =>
    TakeClanBack.make({ payload: { clanName, ownerId } }),
  done: ({ clanName }) => `Nobody owns ${clanName} now`,
});

export const BlockClanButton = actionButton({
  name: "BlockClanButton",
  /** As it is now. */
  props: ClanBlock,
  label: ({ isBlocked }) => (isBlocked ? "Allow again" : "Block"),
  fullLabel: ({ clanName, isBlocked }) =>
    isBlocked ? `Allow ${clanName} again` : `Block ${clanName}`,
  ask: ({ clanName, isBlocked }) =>
    isBlocked
      ? null
      : {
          title: `Block ${clanName}?`,
          description:
            "Nobody can claim or run it, and its logo, banner and links are hidden. Its members and their activities still show. Nothing is deleted.",
          isDangerous: true,
        },
  run: ({ clanId, clanName, isBlocked }) =>
    SetClanBlocked.make({
      payload: { clanId, clanName, isBlocked: !isBlocked },
    }),
  done: ({ clanName, isBlocked }) =>
    isBlocked ? `Allowed ${clanName} again` : `Blocked ${clanName}`,
});
