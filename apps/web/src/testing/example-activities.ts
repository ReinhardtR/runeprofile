import type { ClanActivity } from "@runeprofile/contract/site/clans";
import type { GroupActivity } from "@runeprofile/contract/site/groups";

const DAY = 24 * 60 * 60 * 1000;
const NEWEST = Date.parse("2026-12-30T12:00:00Z");
const PETS = [13262, 7979, 12650, 12646];

/** With everything that can be next to a name, so all of it is there twice. */
export const examplePlayer = {
  username: "Example",
  accountType: { id: 0, key: "normal", name: "Normal" },
  perks: { badge: "supporter", nameEffect: "blood" },
} as const;

/** How the search finds them. */
export const foundPlayer = {
  ...examplePlayer,
  clanName: "The Pax",
  totalLevel: 1500,
};

/** The same player over and over, for a few days. */
export const repeatedActivities = (options: {
  readonly days: number;
  readonly perDay: number;
}): ReadonlyArray<ClanActivity & GroupActivity> =>
  Array.from({ length: options.days * options.perDay }, (_, index) => ({
    id: `${index}`,
    type: "new_item_obtained",
    data: { itemId: PETS[index % PETS.length] ?? 0 },
    createdAt: new Date(
      NEWEST - Math.floor(index / options.perDay) * DAY - index * 1000,
    ).toISOString(),
    account: {
      ...examplePlayer,
      clanName: "The Pax",
      clanRank: 126,
      clanIcon: 126,
    },
  }));
