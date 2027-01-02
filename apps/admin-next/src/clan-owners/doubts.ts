import { Predicate } from "effect";

import type { ClanOwnerCheck } from "@runeprofile/contract/admin-rpc";
import { nameKey } from "@runeprofile/domain/clan-roster";
import { plural } from "@runeprofile/ui/numbers";

import { knownAs } from "../accounts/known-as.ts";
import type { Candidate } from "./clan-owners-api.ts";

const isSame = (a: string, b: string) => nameKey(a) === nameKey(b);

/** Why a name can be that of two clans, and which one is theirs. */
const aboutNames = (
  candidate: Candidate,
  { isNameInUse, renamedFrom }: ClanOwnerCheck,
): string | null => {
  const { clanName, owns } = candidate;
  const username = knownAs(candidate);
  if (renamedFrom === null) {
    return owns === null ? null : `${username} owns ${owns} now.`;
  }
  const isLost = isSame(renamedFrom, clanName);
  if (!isNameInUse) {
    return isLost
      ? `The clan of ${username} had this name before, and no other clan has it now.`
      : `This looks like the new name of ${renamedFrom}, which ${username} owns: they joined both on the same day.`;
  }
  return isLost
    ? `There are two clans with this name. The one of ${username} had it first, until this one got it.`
    : `There are two clans with this name. ${username} owns ${renamedFrom}, which seems to be called ${clanName} now, and another clan here has that name.`;
};

/** What to know before a decision that the two next to each other don't say. */
export const doubtsOf = (
  candidate: Candidate,
  check: ClanOwnerCheck | null,
): ReadonlyArray<string> => {
  const username = knownAs(candidate);
  if (!candidate.isGameOwner) {
    return [
      candidate.bannedName === null
        ? `${username} isn't in the clan with the owner's rank now, so they can't get it.`
        : `${username} is banned, so they can't get it.`,
    ];
  }
  if (check === null) return [];
  const { owner } = candidate;
  const isOther = (name: string) =>
    owner === null || !isSame(name, owner.username);
  const others = check.named.filter(({ name }) => isOther(name));
  const owners = check.otherOwners.filter(isOther);
  return [
    aboutNames(candidate, check),
    check.isKnownPlayer
      ? null
      : `The profile of ${username}, or the name it has now, is less than a month old. So members can mean someone else.`,
    others.length === 0
      ? null
      : `Members name someone else too: ${others
          .map(({ members, name }) => `${name} (${plural(members, "member")})`)
          .join(", ")}.`,
    owners.length === 0
      ? null
      : `Also owner in the game: ${owners.join(", ")}.`,
    check.isNameInUse && check.silent > 0
      ? `${plural(check.silent, "member")} synced lately without naming an owner.`
      : null,
    check.silentStaff === 0
      ? null
      : `${plural(check.silentStaff, "staff member")} synced lately without naming an owner.`,
    candidate.isClanBlocked
      ? "You blocked the clan that has this name now."
      : null,
  ].filter(Predicate.isNotNull);
};
