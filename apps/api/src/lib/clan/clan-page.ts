import { and, eq, getTableColumns, isNull, ne, sql } from "drizzle-orm";

import {
  Database,
  accounts,
  clanLooks,
  clans,
  getClanAccess,
  lockClan,
  lower,
  supporters,
} from "@runeprofile/db";
import { ClanLinks } from "@runeprofile/runescape";

import { deleteClanImages, uploadClanImage } from "~/lib/clan/clan-images";
import {
  RuneProfileAccountNotFoundError,
  RuneProfileClanPageBlockedError,
  RuneProfileClanPageElsewhereError,
  RuneProfileClanSupportRequiredError,
  RuneProfileNotClanEditorError,
} from "~/lib/errors";
import {
  coverClanPage,
  getClanPageElsewhere,
  getPatreonConnection,
} from "~/lib/supporters/supporters";

type Executor = Pick<Database, "select">;

/**
 * The page of a clan, whether it shows or not. It is covered while whoever pays
 * for it is in the clan and still supports us. They don't need a role in it.
 */
const selectLook = (db: Executor) =>
  db
    .select({
      ...getTableColumns(clanLooks),
      sponsor: accounts.username,
      isCovered: sql<boolean>`coalesce(
        ${lower(accounts.clanName)} = ${lower(clans.name)} and not ${accounts.banned} and (
          ${supporters.hasFreeClanPerks} or
          (${supporters.patreonTier} = 'clan' and ${supporters.patreonUserId} = ${clanLooks.patreonUserId})
        ), false)`,
    })
    .from(clanLooks)
    .innerJoin(clans, eq(clans.id, clanLooks.clanId))
    .leftJoin(accounts, eq(accounts.id, clanLooks.sponsorId))
    .leftJoin(supporters, eq(supporters.accountId, clanLooks.sponsorId))
    .$dynamic();

/** What a clan supporter added to the page of their clan, if anything. */
export async function getClanPage(db: Database, clanName: string) {
  const [look] = await selectLook(db).where(
    and(
      eq(lower(clans.name), clanName.toLowerCase()),
      eq(clanLooks.status, "approved"),
      isNull(clans.blockedAt),
    ),
  );
  if (!look?.isCovered) return null;
  const { logo, banner, links } = look;
  return { logo, banner, links };
}

async function getEditor(db: Database, accountId: string) {
  const [access, supporter] = await Promise.all([
    getClanAccess(db, accountId),
    db.query.supporters.findFirst({
      where: eq(supporters.accountId, accountId),
      columns: {
        patreonUserId: true,
        patreonTier: true,
        hasFreeClanPerks: true,
      },
    }),
  ]);
  if (!access) throw RuneProfileAccountNotFoundError;
  const { username, clanName, clanId, role } = access;
  const [look] =
    role && clanId
      ? await selectLook(db).where(eq(clanLooks.clanId, clanId))
      : [];
  // The owner and staff look after one page, so only one of them has to pay.
  const sharedBy =
    look?.isCovered && look.sponsorId !== accountId ? look.sponsor : null;
  // Free clan perks don't need the Patreon, which can cover another clan then.
  const paidBy =
    !sharedBy &&
    !supporter?.hasFreeClanPerks &&
    supporter?.patreonTier === "clan"
      ? supporter.patreonUserId
      : null;
  const elsewhere = paidBy
    ? await getClanPageElsewhere(db, accountId, paidBy, clanId)
    : null;
  return {
    username,
    clan: clanName ? { name: clanName, canEdit: !!role } : null,
    hasClanPerks: !!sharedBy || !!paidBy || !!supporter?.hasFreeClanPerks,
    paidBy,
    /** Whose support pays for it when it's not their own. */
    sharedBy,
    /** False when a saved page needs saving again before it can show. */
    isCovered: look?.isCovered ?? true,
    /** The other profile this Patreon covers the clan page of. */
    elsewhere: elsewhere?.username ?? null,
    patreon: await getPatreonConnection(db, accountId, supporter),
    look,
  };
}

/** What a logged in player sees about their clan's page. */
export async function getClanCustomization(db: Database, accountId: string) {
  const { look, paidBy: _, ...editor } = await getEditor(db, accountId);
  return {
    ...editor,
    /** Null when there is nothing sent in for this clan yet. */
    status: look?.status ?? null,
    page: {
      logo: look?.logo ?? null,
      banner: look?.banner ?? null,
      links: look?.links ?? {},
    },
  };
}

/**
 * Saves the page of the clan this player is in. The first time for a clan it
 * waits for an admin, after that changes show right away. Returns the clan and
 * player when it is newly waiting, so not for each change made while it does.
 */
export async function saveClanPage(
  db: Database,
  bucket: R2Bucket,
  accountId: string,
  changes: {
    links: ClanLinks;
    /** Null takes the picture off, undefined keeps it. */
    logo?: File | null;
    banner?: File | null;
    /** Take it from the other profile, when the Patreon covers that one's. */
    move?: boolean;
  },
) {
  const editor = await getEditor(db, accountId);
  const { username, clan, paidBy } = editor;
  if (!clan?.canEdit) throw RuneProfileNotClanEditorError;
  if (editor.look?.status === "blocked") throw RuneProfileClanPageBlockedError;
  if (!editor.hasClanPerks) throw RuneProfileClanSupportRequiredError;
  if (editor.elsewhere && !changes.move)
    throw RuneProfileClanPageElsewhereError;

  const uploaded: string[] = [];
  try {
    const store = async (kind: "logo" | "banner") => {
      const file = changes[kind];
      if (!file) return file;
      const fileName = await uploadClanImage(bucket, kind, file);
      uploaded.push(fileName);
      return fileName;
    };
    const content = {
      links: changes.links,
      logo: await store("logo"),
      banner: await store("banner"),
    };
    const before = await db.transaction(async (tx) => {
      // Uploading takes a while, in which they could have lost it.
      const { id: clanId } = await lockClan(tx, clan.name);
      const access = await getClanAccess(tx, accountId);
      if (!access?.role || access.clanId !== clanId)
        throw RuneProfileNotClanEditorError;
      const [look] = await selectLook(tx).where(eq(clanLooks.clanId, clanId));

      const isShared = look?.isCovered && look.sponsorId !== accountId;
      if (!isShared && editor.sharedBy)
        throw RuneProfileClanSupportRequiredError;
      if (paidBy && !isShared)
        await coverClanPage(tx, accountId, paidBy, !!changes.move, clanId);
      const saved = await tx
        .insert(clanLooks)
        .values({
          clanId,
          sponsorId: accountId,
          patreonUserId: paidBy,
          ...content,
        })
        .onConflictDoUpdate({
          target: clanLooks.clanId,
          set: {
            ...content,
            ...(!isShared && { sponsorId: accountId, patreonUserId: paidBy }),
            updatedAt: sql`now()`,
          },
          // Checked here, for when an admin blocks it at this very moment.
          setWhere: ne(clanLooks.status, "blocked"),
        })
        .returning({ clanId: clanLooks.clanId });
      if (saved.length === 0) throw RuneProfileClanPageBlockedError;
      return look;
    });
    await deleteClanImages(bucket, [
      changes.logo !== undefined ? before?.logo : null,
      changes.banner !== undefined ? before?.banner : null,
    ]);
    return before ? null : { clanName: clan.name, username };
  } catch (error) {
    await deleteClanImages(bucket, uploaded);
    throw error;
  }
}
