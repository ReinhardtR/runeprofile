import { afterEach, describe, expect, test, vi } from "vitest";

import { Database } from "@runeprofile/db";
import {
  HARDCORE_MAIN_ACCOUNT_TYPE_ID,
  HiscoreData,
  SKILLS,
} from "@runeprofile/runescape";

import {
  compareWithHiscores,
  nameChangedSince,
  verifyNameOwnership,
} from "~/lib/profiles/name-ownership";

const DAY = 86400000;
const daysAgo = (days: number) =>
  new Date(Date.now() - days * DAY).toISOString();

const hiscores = (xp: Record<string, number>): HiscoreData => ({
  skills: Object.entries(xp).map(([name, value], id) => ({
    id,
    name,
    rank: 1,
    level: 1,
    xp: value,
  })),
  activities: [],
});

const ENTRY = hiscores({
  Overall: 2_000_000,
  Attack: 1_000_000,
  Cooking: 1_000_000,
  Sailing: -1,
});
const OWNER = { Attack: 1_010_000, Cooking: 1_000_000, Sailing: 50 };
const BEHIND = { Attack: 100_000, Cooking: 100_000 };
const AHEAD = { Attack: 5_000_000, Cooking: 100_000 };

describe("compareWithHiscores", () => {
  test("owner matches despite XP gained since the last logout", () => {
    expect(compareWithHiscores(ENTRY, OWNER, BEHIND)).toEqual({
      claimantMatches: true,
      holderMismatches: true,
      holderHasImpossibleXp: false,
    });
  });

  test("a holder with more XP than the entry cannot own the name", () => {
    expect(
      compareWithHiscores(ENTRY, OWNER, AHEAD)?.holderHasImpossibleXp,
    ).toBe(true);
  });

  test("an entry without ranked skills proves nothing", () => {
    expect(
      compareWithHiscores(hiscores({ Overall: 0, Attack: -1 }), OWNER, {}),
    ).toBeNull();
  });
});

describe("nameChangedSince", () => {
  const changedInto = (newName: string, days: number) =>
    nameChangedSince(
      [{ oldName: "old", newName, resolvedAt: daysAgo(days) }],
      "New_Name",
      daysAgo(5),
    );

  test("only a change into the name since the holder's sync counts", () => {
    expect(changedInto("new name", 2)).toBe(true);
    expect(changedInto("new name", 10)).toBe(false);
    expect(changedInto("other", 2)).toBe(false);
  });
});

describe("verifyNameOwnership", () => {
  afterEach(() => vi.unstubAllGlobals());

  function verify(options: {
    idleDays: number;
    claimant?: Record<string, number>;
    holder?: Record<string, number>;
    entry?: HiscoreData | null;
    changes?: unknown;
    checkedRecently?: boolean;
    accountType?: number;
    holderAccountType?: number;
    down?: boolean;
  }) {
    const respond = (body: unknown) =>
      body ? Response.json(body) : new Response(null, { status: 404 });
    const fetchMock = vi.fn(async (url: string) =>
      options.down
        ? new Response(null, { status: 502 })
        : url.includes("wiseoldman")
          ? respond(options.changes)
          : respond(options.entry === undefined ? ENTRY : options.entry),
    );
    vi.stubGlobal("fetch", fetchMock);

    const put = vi.fn(async () => {});
    const kv = {
      get: async () => (options.checkedRecently ? "x" : null),
      put,
    } as unknown as KVNamespace;
    const holder: Record<string, number> = options.holder ?? BEHIND;
    const xp = SKILLS.map((name) => holder[name] ?? -1);
    const db = {
      query: {
        hiscoreChecks: { findFirst: async () => undefined },
        playerSkills: { findFirst: async () => ({ xp }) },
      },
    } as unknown as Database;

    return verifyNameOwnership(db, kv, {
      name: "New Name",
      claimant: {
        id: "c",
        accountType: options.accountType ?? 0,
        skills: options.claimant ?? OWNER,
      },
      holder: {
        id: "h",
        accountType: options.holderAccountType ?? 0,
        updatedAt: daysAgo(options.idleDays),
      },
    }).then((verdict) => ({ verdict, fetchMock, put }));
  }

  test("never evicts a holder who synced within a day", async () => {
    const { verdict, fetchMock } = await verify({
      idleDays: 0.5,
      holder: AHEAD,
    });
    expect(verdict).toEqual({ proven: false, reason: "holder-active" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("holder XP the entry lacks settles it without Wise Old Man", async () => {
    const { verdict, fetchMock } = await verify({ idleDays: 2, holder: AHEAD });
    expect(verdict).toEqual({ proven: true, evidence: "holder-xp" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("Wise Old Man settles it for a recently active holder", async () => {
    const { verdict } = await verify({
      idleDays: 2,
      changes: [
        { oldName: "Old Name", newName: "New Name", resolvedAt: daysAgo(1) },
      ],
    });
    expect(verdict).toEqual({ proven: true, evidence: "wise-old-man" });
  });

  test("a hiscores match alone waits, then settles after 14 idle days", async () => {
    const early = await verify({ idleDays: 13 });
    expect(early.verdict).toEqual({ proven: false, reason: "uncorroborated" });
    expect(early.put).toHaveBeenCalledOnce();
    const later = await verify({ idleDays: 15 });
    expect(later.verdict).toEqual({ proven: true, evidence: "holder-idle" });
  });

  test.each([
    ["claimant-mismatch", { claimant: BEHIND }],
    ["holder-matches", { holder: OWNER }],
    ["no-hiscores", { entry: null }],
    ["unavailable", { down: true }],
    ["hardcore-main", { accountType: HARDCORE_MAIN_ACCOUNT_TYPE_ID }],
    ["hardcore-main", { holderAccountType: HARDCORE_MAIN_ACCOUNT_TYPE_ID }],
    ["checked-recently", { checkedRecently: true }],
  ])("%s proves nothing, even when idle", async (reason, options) => {
    const { verdict } = await verify({ idleDays: 20, ...options });
    expect(verdict).toEqual({ proven: false, reason });
  });
});
