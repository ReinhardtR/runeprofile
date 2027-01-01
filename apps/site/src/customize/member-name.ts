import type { Html } from "effect/ui/html";

import type { Member } from "@runeprofile/contract/site/clans";
import { accountTypeOf } from "@runeprofile/domain/account";

import { PlayerName } from "../supporter/player-name.ts";

/** What the clan's page knows of its members, by their name. */
export type MembersByName = ReadonlyMap<string, Member>;

export const byName = (members: ReadonlyArray<Member> = []): MembersByName =>
  new Map(members.map((member) => [member.username, member]));

const REGULAR = accountTypeOf(0);

/** Like on the clan's page. Only a face and a name for who isn't on there. */
export const MemberName = <M>(
  h: Html.H<M>,
  options: {
    readonly username: string;
    readonly members: MembersByName;
    /** Of the place that it's in: the same player can be in several. */
    readonly in: string;
  },
) => {
  const { username, members } = options;
  const member = members.get(username);
  return PlayerName(h, {
    username,
    accountType: member?.accountType ?? REGULAR,
    perks: member?.perks ?? null,
    rank: { icon: null },
    hasFace: true,
    key: `${options.in}-${username}`,
  }).class("text-game");
};
