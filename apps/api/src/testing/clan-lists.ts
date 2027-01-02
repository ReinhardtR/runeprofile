import { CLAN_OWNER_RANK } from "@runeprofile/domain/clan";

const TITLES = {
  1: { icon: 1, title: "Member" },
  5: { icon: 50, title: "Captain" },
  [CLAN_OWNER_RANK]: { icon: 126, title: "Owner" },
};

/** What the game of staff says about The Pax, where Alice is the owner. */
export const listOf = (
  names: ReadonlyArray<string>,
  {
    ranks = {},
    joinedOn = {},
    clanName = "The Pax",
    isAutomatic = false,
  }: {
    readonly ranks?: { readonly [name: string]: number };
    readonly joinedOn?: { readonly [name: string]: string };
    readonly clanName?: string;
    readonly isAutomatic?: boolean;
  } = {},
) => ({
  clanName,
  members: names.map((name) => ({
    name,
    rank: ranks[name] ?? (name === "Alice" ? CLAN_OWNER_RANK : 1),
    joinedOn: joinedOn[name] ?? null,
  })),
  titles: TITLES,
  isAutomatic,
});
