import type { ClanSyncChanges } from "@runeprofile/contract/site/customize";

const count = (amount: number, one: string, many = `${one}s`) =>
  `${amount} ${amount === 1 ? one : many}`;

/** What a list changed, in a few words. */
export const summaryOf = ({ leavers, rankChanges }: ClanSyncChanges) => {
  const parts = [
    leavers.length > 0 && `${leavers.length} left`,
    rankChanges.length > 0 && count(rankChanges.length, "new rank"),
  ].filter((part) => part !== false);
  return parts.length > 0 ? parts.join(", ") : "No changes";
};

/** Over the players that one is about, before or after it was used. */
export const titlesOf = (
  { leavers, rankChanges }: ClanSyncChanges,
  isDone: boolean,
) => {
  const left = count(leavers.length, "member");
  const changed = count(rankChanges.length, "member");
  if (isDone) {
    return {
      leavers: `${left} left the clan`,
      rankChanges: `${changed} got another rank`,
    };
  }
  return {
    leavers: `${left} will leave the clan`,
    rankChanges: `${changed} will get another rank`,
  };
};

export const renamedText = (names: ReadonlyArray<string>) =>
  names.length === 1
    ? `${names[0]} probably has another name now, so they stay in the clan.`
    : `${names.join(", ")} probably have another name now, so they stay in the clan.`;

export const listText = (listed: number, without: number) => {
  const names = `It has ${count(listed, "name")}`;
  return without === 0
    ? `${names}.`
    : `${names}, ${without} without a RuneProfile.`;
};
