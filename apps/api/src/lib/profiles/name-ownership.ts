import { eq } from "drizzle-orm";

import { Database, skills } from "@runeprofile/db";
import {
  HISCORE_LEADERBOARDS,
  HiscoreData,
  getHiscoreLeaderboardForAccountType,
  isPlaceholderUsername,
} from "@runeprofile/runescape";

/**
 * Evidence for who really owns a contested name.
 *
 * A sync is unauthenticated and can be faked, so nothing the claimant sends is
 * enough to take a name. The official hiscores must show the claimant's XP
 * and not the holder's, and on top of that one of these must hold:
 *  - the holder has XP the hiscores entry lacks. XP never drops, so the name
 *    cannot be theirs;
 *  - Wise Old Man approved a change into this name that the holder predates;
 *  - the holder has been idle for UNCORROBORATED_IDLE_DAYS.
 *
 * Hardcore Mains are left to the 30-day rule: their hiscores may keep an old
 * entry for a character that moved on, which would count against its owner.
 */

const DAY_MS = 86400000;

// Hiscores only update on logout, so a holder who synced recently can look
// wrong while playing. They are never evicted on evidence.
export const MIN_HOLDER_IDLE_DAYS = 1;
export const UNCORROBORATED_IDLE_DAYS = 14;

// XP differences as a share of the hiscores entry's total XP.
const MATCH_MAX_DIFF = 0.02;
const MISMATCH_MIN_DIFF = 0.1;

const REQUEST_TIMEOUT_MS = 4000;
// Autosyncs retry the claim, so a failed check is not repeated on every one.
const RETRY_AFTER_SECONDS = 3600;
const RETRY_UNAVAILABLE_SECONDS = 300;
// Shared between claimants, so claims on one name cannot flood either site.
const RESPONSE_CACHE_SECONDS = 300;

// Wise Old Man asks for a way to contact us.
const USER_AGENT = "RuneProfile (https://runeprofile.com)";

export type SkillXp = Record<string, number>;

export type NameChange = {
  oldName: string;
  newName: string;
  resolvedAt: string | null;
};

export type OwnershipVerdict =
  | { proven: true; evidence: "holder-xp" | "wise-old-man" | "holder-idle" }
  | { proven: false; reason: string };

type Holder = { id: string; updatedAt: string };

const normalizeSkills = (xp: SkillXp) =>
  new Map(
    Object.entries(xp).map(([name, value]) => [name.toLowerCase(), value]),
  );

// Spaces, underscores and hyphens are the same character in display names.
const normalizeName = (name: string) =>
  name.toLowerCase().replace(/[_\-\s]/g, " ");

export function compareWithHiscores(
  hiscores: HiscoreData,
  claimantXp: SkillXp,
  holderXp: SkillXp,
) {
  const claimant = normalizeSkills(claimantXp);
  const holder = normalizeSkills(holderXp);
  let total = 0;
  let claimantDiff = 0;
  let holderDiff = 0;
  let holderExcess = 0;

  for (const { name, xp } of hiscores.skills) {
    // Unranked skills are reported as -1.
    if (name === "Overall" || xp <= 0) continue;
    const key = name.toLowerCase();
    const held = holder.get(key) ?? 0;
    total += xp;
    claimantDiff += Math.abs((claimant.get(key) ?? 0) - xp);
    holderDiff += Math.abs(held - xp);
    holderExcess += Math.max(0, held - xp);
  }

  if (total === 0) return null;

  return {
    claimantMatches: claimantDiff / total <= MATCH_MAX_DIFF,
    holderMismatches: holderDiff / total >= MISMATCH_MIN_DIFF,
    holderHasImpossibleXp: holderExcess / total >= MISMATCH_MIN_DIFF,
  };
}

/** Whether the name's latest change is the claimant's, or postdates the holder. */
export function nameChangeSupportsClaim(
  changes: NameChange[],
  input: {
    name: string;
    claimantUsername: string | null;
    holderUpdatedAt: string;
  },
): boolean {
  const wanted = normalizeName(input.name);
  const latest = changes
    .filter(
      (change) => change.resolvedAt && normalizeName(change.newName) === wanted,
    )
    .sort((a, b) => Date.parse(b.resolvedAt!) - Date.parse(a.resolvedAt!))[0];
  if (!latest) return false;

  const { claimantUsername } = input;
  if (
    claimantUsername &&
    !isPlaceholderUsername(claimantUsername) &&
    normalizeName(latest.oldName) === normalizeName(claimantUsername)
  ) {
    return true;
  }
  return (
    new Date(latest.resolvedAt!).getTime() >
    new Date(input.holderUpdatedAt).getTime()
  );
}

/** The parsed body, null when there is none (404), or "unavailable". */
async function fetchJson<T>(url: string): Promise<T | null | "unavailable"> {
  try {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      cf: {
        cacheEverything: true,
        cacheTtlByStatus: { "200-299": RESPONSE_CACHE_SECONDS },
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status === 404) return null;
    return response.ok ? ((await response.json()) as T) : "unavailable";
  } catch {
    return "unavailable";
  }
}

export async function verifyNameOwnership(
  db: Database,
  kv: KVNamespace,
  input: {
    name: string;
    claimant: {
      id: string;
      username: string | null;
      accountType: number;
      skills: SkillXp;
    };
    holder: Holder;
  },
): Promise<OwnershipVerdict> {
  const { name, claimant, holder } = input;

  const idleDays = (Date.now() - new Date(holder.updatedAt).getTime()) / DAY_MS;
  if (idleDays < MIN_HOLDER_IDLE_DAYS) {
    return { proven: false, reason: "holder-active" };
  }

  const leaderboard = getHiscoreLeaderboardForAccountType(claimant.accountType);
  if (leaderboard !== "normal") {
    return { proven: false, reason: "hardcore-main" };
  }

  const retryKey = `name-check:${claimant.id}:${name.toLowerCase()}`;
  if (await kv.get(retryKey)) {
    return { proven: false, reason: "checked-recently" };
  }

  const check = async (): Promise<OwnershipVerdict> => {
    const query = encodeURIComponent(name);
    const hiscores = await fetchJson<HiscoreData>(
      `${HISCORE_LEADERBOARDS[leaderboard].url}?player=${query}`,
    );
    if (hiscores === "unavailable") {
      return { proven: false, reason: "unavailable" };
    }
    if (!hiscores) return { proven: false, reason: "no-hiscores" };

    const holderSkills = await db
      .select({ name: skills.name, xp: skills.xp })
      .from(skills)
      .where(eq(skills.accountId, holder.id));
    const result = compareWithHiscores(
      hiscores,
      claimant.skills,
      Object.fromEntries(holderSkills.map((skill) => [skill.name, skill.xp])),
    );
    if (!result) return { proven: false, reason: "no-hiscores" };
    if (!result.claimantMatches) {
      return { proven: false, reason: "claimant-mismatch" };
    }
    if (!result.holderMismatches) {
      return { proven: false, reason: "holder-matches" };
    }

    if (result.holderHasImpossibleXp) {
      return { proven: true, evidence: "holder-xp" };
    }
    if (idleDays >= UNCORROBORATED_IDLE_DAYS) {
      return { proven: true, evidence: "holder-idle" };
    }

    // Only asked when its answer decides the outcome: it is rate limited.
    const changes = await fetchJson<NameChange[]>(
      `https://api.wiseoldman.net/v2/players/${query}/names`,
    );
    if (changes === "unavailable") {
      return { proven: false, reason: "unavailable" };
    }
    if (
      changes &&
      nameChangeSupportsClaim(changes, {
        name,
        claimantUsername: claimant.username,
        holderUpdatedAt: holder.updatedAt,
      })
    ) {
      return { proven: true, evidence: "wise-old-man" };
    }
    return { proven: false, reason: "uncorroborated" };
  };

  const verdict = await check();
  if (!verdict.proven) {
    await kv.put(retryKey, verdict.reason, {
      expirationTtl:
        verdict.reason === "unavailable"
          ? RETRY_UNAVAILABLE_SECONDS
          : RETRY_AFTER_SECONDS,
    });
  }
  return verdict;
}
