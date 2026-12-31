import type { Html } from "effect/ui/html";

import type { ClanMember } from "@runeprofile/domain/clan";

import { PlayerName } from "../supporter/player-name.ts";

export const MemberName = <M>(h: Html.H<M>, member: ClanMember) => {
  const { username, accountType, perks, clan } = member;
  return PlayerName(h, { username, accountType, perks, rank: clan });
};
