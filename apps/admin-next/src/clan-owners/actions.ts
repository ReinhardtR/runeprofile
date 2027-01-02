import { Schema } from "effect";

import {
  ClanBlock,
  ClanNameReturn,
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
  GiveClanNameBack,
  SetClanBlocked,
  TakeClanBack,
} from "./queries.ts";

const nameOf = ({ candidate }: { readonly candidate: Candidate }) =>
  knownAs(candidate);

const grant = Schema.Struct({ candidate: Candidate, evidence: ClanOwnerCheck });
type Grant = typeof grant.Type;

/** What it means when they already have a clan that is called this now. */
const describeRename = ({ candidate, evidence }: Grant): string => {
  const { clanName, owner } = candidate;
  const from = evidence.renamedFrom;
  const theirs =
    from?.toLowerCase() === clanName.toLowerCase()
      ? `The clan of ${knownAs(candidate)}`
      : from;
  const gets = `${theirs} gets this name, and keeps its page, staff and competitions.`;
  if (!evidence.isNameInUse) return gets;
  const other =
    owner === null
      ? "The clan that has it now"
      : `The clan of ${knownAs(owner)}`;
  return `${gets} ${other} keeps its own too, but has no name here until it gets another one in the game, or you give it back.`;
};

const describeGrant = ({ candidate }: Grant): string => {
  const { owner, owns } = candidate;
  const username = knownAs(candidate);
  return [
    owner !== null &&
      `${knownAs(owner)} loses the clan. Its staff stays, so take it back first if ${knownAs(owner)} picked the wrong people.`,
    owns !== null && `${username} loses ${owns}, as someone can own one clan.`,
    `${username} can change its page, pick staff and update the ranks of members.`,
  ]
    .filter((effect) => effect !== false)
    .join(" ");
};

const isRename = ({ evidence }: Grant) => evidence.renamedFrom !== null;

export const MakeOwnerButton = actionButton({
  name: "MakeOwnerButton",
  props: grant,
  variant: ({ evidence }) => (isProven(evidence) ? "primary" : "secondary"),
  label: (props) =>
    isRename(props)
      ? "Give their clan this name"
      : `Make ${nameOf(props)} the owner`,
  ask: (props) => {
    const { clanName } = props.candidate;
    return {
      title: isRename(props)
        ? `Give the name ${clanName} to the clan of ${nameOf(props)}?`
        : `Make ${nameOf(props)} the owner of ${clanName}?`,
      description: isRename(props)
        ? describeRename(props)
        : describeGrant(props),
      isDangerous: !isProven(props.evidence) || props.evidence.isNameInUse,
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
  ask: (props) => {
    const { clanName } = props.candidate;
    return {
      title: `Turn down the claim of ${nameOf(props)} on ${clanName}?`,
      description: `${nameOf(props)} can't claim ${clanName} again. You can still make them the owner yourself, on the page of the clan.`,
      isDangerous: true,
    };
  },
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

export const GiveNameBackButton = actionButton({
  name: "GiveNameBackButton",
  props: Schema.Struct({
    ...ClanNameReturn.fields,
    ownerName: Schema.NullOr(Schema.String),
  }),
  label: () => "Give the name back",
  fullLabel: ({ clanName, ownerName }) =>
    ownerName === null
      ? `Give the name ${clanName} back`
      : `Give the clan of ${ownerName} the name ${clanName} back`,
  run: ({ clanId, clanName }) =>
    GiveClanNameBack.make({ payload: { clanId, clanName } }),
  done: ({ clanName }) => `${clanName} has its name again`,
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
