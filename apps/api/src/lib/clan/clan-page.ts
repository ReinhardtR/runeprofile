import { and, eq, ne, or, sql } from "drizzle-orm";

import {
  Database,
  accounts,
  clanPages,
  lower,
  supporters,
} from "@runeprofile/db";
import { CLAN_OWNER_RANK, ClanLinks } from "@runeprofile/runescape";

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

/** Whether a player may change the page of the clan they are in. */
export const canEditClanPage = (account: {
  clanName: string | null;
  clanRank: number | null;
  supporter: { isClanEditor: boolean } | null;
}) =>
  !!account.clanName &&
  (account.clanRank === CLAN_OWNER_RANK || !!account.supporter?.isClanEditor);

const isSameClan = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase();

/** What a clan supporter added to the page of their clan, if anything. */
export async function getClanPage(db: Database, clanName: string) {
  const name = clanName.toLowerCase();
  const [page] = await db
    .select({
      logo: clanPages.logo,
      banner: clanPages.banner,
      links: clanPages.links,
    })
    .from(clanPages)
    .innerJoin(accounts, eq(accounts.id, clanPages.accountId))
    .innerJoin(supporters, eq(supporters.accountId, clanPages.accountId))
    .where(
      and(
        eq(lower(clanPages.clanName), name),
        eq(clanPages.status, "approved"),
        // Gone as soon as whoever made it leaves, may not edit it anymore or
        // stops supporting. Coming back brings it back.
        eq(lower(accounts.clanName), name),
        or(
          eq(accounts.clanRank, CLAN_OWNER_RANK),
          eq(supporters.isClanEditor, true),
        ),
        eq(accounts.banned, false),
        or(
          and(
            eq(supporters.patreonTier, "clan"),
            eq(supporters.hasPatreonClanPage, true),
          ),
          eq(supporters.hasFreeClanPerks, true),
        ),
      ),
    )
    .limit(1);
  return page ?? null;
}

async function getEditor(db: Database, accountId: string) {
  const account = await db.query.accounts.findFirst({
    where: eq(accounts.id, accountId),
    columns: { username: true, clanName: true, clanRank: true },
    with: {
      supporter: {
        columns: {
          patreonUserId: true,
          patreonTier: true,
          hasPatreonClanPage: true,
          hasFreeClanPerks: true,
          isClanEditor: true,
        },
      },
      clanPage: true,
    },
  });
  if (!account) throw RuneProfileAccountNotFoundError;
  const { username, clanName, supporter, clanPage } = account;
  // Free clan perks don't need the Patreon, which can cover another clan then.
  const paidBy =
    !supporter?.hasFreeClanPerks && supporter?.patreonTier === "clan"
      ? supporter.patreonUserId
      : null;
  const elsewhere = paidBy
    ? await getClanPageElsewhere(db, accountId, paidBy)
    : null;
  return {
    username,
    clan: clanName
      ? { name: clanName, canEdit: canEditClanPage(account) }
      : null,
    hasClanPerks: !!paidBy || !!supporter?.hasFreeClanPerks,
    paidBy,
    /** False when a saved page needs saving again before it can show. */
    isCovered: !paidBy || !!supporter?.hasPatreonClanPage,
    /** The other profile this Patreon covers the clan page of. */
    elsewhere: elsewhere?.username ?? null,
    patreon: await getPatreonConnection(db, accountId, supporter),
    page: clanPage,
  };
}

/** What a logged in player sees about their clan's page. */
export async function getClanCustomization(db: Database, accountId: string) {
  const { page, clan, paidBy: _, ...editor } = await getEditor(db, accountId);
  // Approval was for that clan. Another one has to be sent in again.
  const isOtherClan =
    page?.status !== "blocked" &&
    !(page && clan && isSameClan(page.clanName, clan.name));
  return {
    ...editor,
    clan,
    /** Null when there is nothing sent in for this clan yet. */
    status: page && !isOtherClan ? page.status : null,
    page: {
      logo: page?.logo ?? null,
      banner: page?.banner ?? null,
      links: page?.links ?? {},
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
  const { username, clan, hasClanPerks, paidBy, elsewhere, page } =
    await getEditor(db, accountId);
  if (!hasClanPerks) throw RuneProfileClanSupportRequiredError;
  if (!clan?.canEdit) throw RuneProfileNotClanEditorError;
  if (page?.status === "blocked") throw RuneProfileClanPageBlockedError;
  if (elsewhere && !changes.move) throw RuneProfileClanPageElsewhereError;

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
      clanName: clan.name,
      links: changes.links,
      logo: await store("logo"),
      banner: await store("banner"),
    };
    await db.transaction(async (tx) => {
      if (paidBy) await coverClanPage(tx, accountId, paidBy, !!changes.move);
      const saved = await tx
        .insert(clanPages)
        .values({ accountId, ...content })
        .onConflictDoUpdate({
          target: clanPages.accountId,
          set: {
            ...content,
            status: sql`case when ${lower(clanPages.clanName)} = ${clan.name.toLowerCase()} then ${clanPages.status} else 'pending' end`,
          },
          // Checked again, for when an admin blocks it at this very moment.
          setWhere: ne(clanPages.status, "blocked"),
        })
        .returning({ accountId: clanPages.accountId });
      if (saved.length === 0) throw RuneProfileClanPageBlockedError;
    });
  } catch (error) {
    await deleteClanImages(bucket, uploaded);
    throw error;
  }

  const isReplaced = (kind: "logo" | "banner") => changes[kind] !== undefined;
  await deleteClanImages(bucket, [
    isReplaced("logo") ? page?.logo : null,
    isReplaced("banner") ? page?.banner : null,
  ]);

  const isKnown = !!page && isSameClan(page.clanName, clan.name);
  return isKnown ? null : { clanName: clan.name, username };
}
