import { eq } from "drizzle-orm";

import { Database, accounts, nameChanges } from "@runeprofile/db";
import { isPlaceholderUsername } from "@runeprofile/runescape";

const isSameName = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase();

/**
 * Remembers that a player has another name in the game. The account id stays the
 * same, so unlike on the hiscores this is certain. Call it before the reported
 * name is stored, in the same transaction.
 */
export async function recordNameChange(
  tx: Pick<Database, "select" | "insert">,
  accountId: string,
  names: { last: string; reported: string },
) {
  if (isSameName(names.last, names.reported)) return;
  // Locked, because another sync may be reporting the same change right now.
  const [account] = await tx
    .select({ reportedName: accounts.reportedName })
    .from(accounts)
    .where(eq(accounts.id, accountId))
    .for("no key update");
  const oldName = account?.reportedName ?? names.last;
  if (isSameName(oldName, names.reported) || isPlaceholderUsername(oldName)) {
    return;
  }
  await tx
    .insert(nameChanges)
    .values({ accountId, oldName, newName: names.reported });
}
