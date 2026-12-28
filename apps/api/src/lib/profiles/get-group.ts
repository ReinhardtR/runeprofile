import { asc, eq } from "drizzle-orm";

import { Database, accounts, lower } from "@runeprofile/db";
import { AccountTypes, COLLECTION_LOG_ITEMS } from "@runeprofile/runescape";

import { RuneProfileAccountNotFoundError } from "~/lib/errors";
import { itemColumns, listItems } from "~/lib/profiles/player-items";
import { getNamePerks, supportColumns } from "~/lib/supporters/supporters";

export type Group = Awaited<ReturnType<typeof getGroup>>;

export async function getGroup(db: Database, groupName: string) {
  const members = await db.query.accounts.findMany({
    where: eq(lower(accounts.groupName), groupName.toLowerCase()),
    orderBy: [asc(lower(accounts.username))],
    with: {
      playerItems: { columns: itemColumns },
      supporter: { columns: supportColumns },
    },
    columns: {
      id: true,
      username: true,
      accountType: true,
      groupName: true,
      clanName: true,
      clanRank: true,
      clanIcon: true,
      clanTitle: true,
      defaultClogPage: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (members.length === 0) {
    throw RuneProfileAccountNotFoundError;
  }

  const itemsOfMembers = await Promise.all(
    members.map((member) => listItems(db, member.id, member.playerItems)),
  );

  const formattedMembers = members.map((member, i) => {
    const accountType =
      AccountTypes.find((type) => type.id === member.accountType) ||
      AccountTypes[0];

    const isClanFilled =
      !!member.clanName &&
      member.clanRank !== null &&
      member.clanIcon !== null &&
      !!member.clanTitle;

    const clan = isClanFilled
      ? {
          name: member.clanName!,
          rank: member.clanRank!,
          icon: member.clanIcon!,
          title: member.clanTitle!,
        }
      : null;

    const items = itemsOfMembers[i]!.map((item) => {
      const itemName = COLLECTION_LOG_ITEMS[item.id];
      return {
        id: item.id,
        name: itemName || "Unknown",
        quantity: item.quantity,
      };
    });

    return {
      username: member.username,
      accountType,
      perks: getNamePerks(member.supporter),
      clan,
      defaultClogPage: member.defaultClogPage,
      createdAt: member.createdAt,
      updatedAt: member.updatedAt,
      items,
    };
  });

  return {
    groupName: members[0]?.groupName || groupName,
    members: formattedMembers,
  };
}
