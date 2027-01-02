import { assert, it } from "@effect/vitest";

import type { NameCheck } from "@runeprofile/contract/admin-rpc";

import { Timestamp } from "../api/timestamp.ts";
import { verdictOf } from "./verdict.ts";

type Fit = NameCheck["claimant"]["fit"];

const FREE = { name: "Ex Free", holder: null };
const OLD = {
  name: "Ex Old",
  holder: {
    username: "Ex Old",
    updatedAt: Timestamp.make("2026-03-07 12:00:00"),
    idleDays: 300,
    isStale: true,
  },
};

const owner = (fit: Fit) => ({ totalLevel: 1500, fit });
const known = (claimant: Fit, holder?: Fit): NameCheck => ({
  hiscores: "known",
  claimant: owner(claimant),
  holder: holder === undefined ? null : owner(holder),
});
const without = (
  hiscores: "unknown" | "unavailable",
  hasHolder: boolean,
): NameCheck => ({
  hiscores,
  claimant: owner(null),
  holder: hasHolder ? owner(null) : null,
});

const HAS_IT = "Ex Old has it, last here 300 days ago";
const NOBODY = "Nobody has it now";

for (const [wantedName, check, isFree, tag, facts] of [
  [FREE, known("match"), true, "Free", `${NOBODY}. Hiscores match Ex Iron`],
  [
    FREE,
    without("unknown", false),
    true,
    "Free",
    `${NOBODY}. Not on the hiscores`,
  ],
  [
    FREE,
    known("mismatch"),
    false,
    "Not sure",
    `${NOBODY}. Hiscores don't match Ex Iron`,
  ],
  [
    FREE,
    known("close"),
    false,
    "Not sure",
    `${NOBODY}. Hiscores are close to Ex Iron, not the same`,
  ],
  [
    FREE,
    known("match", "mismatch"),
    false,
    "Not sure",
    "This changed since you opened the page",
  ],
  [
    FREE,
    without("unavailable", false),
    false,
    "Couldn't check",
    `${NOBODY}. The hiscores didn't answer`,
  ],
  [
    FREE,
    null,
    false,
    "Couldn't check",
    `${NOBODY}. The hiscores didn't answer`,
  ],
  [
    OLD,
    known("match", "mismatch"),
    true,
    "Free",
    `${HAS_IT}. Hiscores match Ex Iron`,
  ],
  [
    OLD,
    known("mismatch", "match"),
    false,
    "Is Ex Old's",
    "Hiscores match Ex Old, last here 300 days ago",
  ],
  [
    OLD,
    known("match", "match"),
    false,
    "Not sure",
    `${HAS_IT}. Hiscores match both`,
  ],
  [
    OLD,
    known("mismatch", "mismatch"),
    false,
    "Not sure",
    `${HAS_IT}. Hiscores don't match Ex Iron`,
  ],
  [
    OLD,
    without("unknown", true),
    false,
    "Not sure",
    `${HAS_IT}. Not on the hiscores`,
  ],
  [
    OLD,
    without("unavailable", true),
    false,
    "Couldn't check",
    `${HAS_IT}. The hiscores didn't answer`,
  ],
] as const) {
  it(`says "${tag}" of ${wantedName.name}: ${facts}`, () => {
    const verdict = verdictOf({ username: "Ex Iron", wantedName }, check);
    assert.deepStrictEqual(
      [verdict.isFree, verdict.tag[0], verdict.facts],
      [isFree, tag, facts],
    );
  });
}
