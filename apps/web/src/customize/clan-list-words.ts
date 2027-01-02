import type {
  ClanSyncChanges,
  ClanSyncs,
} from "@runeprofile/contract/site/customize";
import { plural } from "@runeprofile/ui/numbers";

/** What a list changed, in a few words. */
export const summaryOf = ({ leavers, rankChanges }: ClanSyncChanges) => {
  const parts = [
    leavers.length > 0 && `${leavers.length} left`,
    rankChanges.length > 0 && plural(rankChanges.length, "new rank"),
  ].filter((part) => part !== false);
  return parts.length > 0 ? parts.join(", ") : "No changes";
};

/** They stay, as they are on the list with the new name. */
export const newNamesText = (
  names: NonNullable<ClanSyncs["waiting"]>["newNames"],
) =>
  names.map(({ before, now }) => `${before} is called ${now} now.`).join(" ");

export const renamedText = (names: ReadonlyArray<string>) =>
  names.length === 1
    ? `${names[0]} probably has another name now, so they stay in the clan.`
    : `${names.join(", ")} probably have another name now, so they stay in the clan.`;
