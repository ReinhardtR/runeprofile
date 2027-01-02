import { assert, it } from "@effect/vitest";
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import { Timestamp } from "../api/timestamp.ts";
import { RefusedProfile } from "../bans/bans-api.ts";
import { Candidate } from "../clan-owners/clan-owners-api.ts";
import { SentPage } from "../clan-pages/clan-pages-api.ts";
import { ListedDiscrepancy } from "../discrepancies/discrepancies-api.ts";
import type { DuplicatesAccount } from "../duplicates/duplicates-api.ts";
import { NameClaim } from "../names/names-api.ts";
import {
  candidate,
  exampleAnswers,
  nameClaim,
} from "../testing/example-answers.ts";
import { accountIdOf } from "../testing/rows.ts";
import { doubleEntriesOf, entriesOf } from "./entries.ts";

const refused = (
  owner: string,
  more: Partial<RefusedProfile>,
): RefusedProfile => ({
  accountId: accountIdOf(owner),
  username: "Example",
  sign: "skills_set_to_99",
  isOnHiscores: false,
  days: 1,
  isAllowed: false,
  lastRefusedAt: Timestamp.make("2026-01-01 12:00:00"),
  ...more,
});

it("lists the newest first, each with an id of its own and none with an account id", () => {
  const nothing = AsyncResult.success([]);
  const older = refused("first", {});
  const newer = refused("second", {
    lastRefusedAt: Timestamp.make("2026-01-02 12:00:00"),
  });
  const letIn = refused("let in", { isAllowed: true });
  const entries = entriesOf(
    {
      names: AsyncResult.initial(),
      claims: nothing,
      pages: nothing,
      items: nothing,
      refused: AsyncResult.success([older, newer, letIn]),
    },
    [],
  );
  assert.deepStrictEqual(
    entries.map(({ id, of }) => [id, of]),
    [
      ["refused: Example", newer],
      ["refused: Example (2)", older],
    ],
  );
});

const read = <T, E>(item: Schema.Codec<T, E>, answers: unknown) =>
  AsyncResult.success(
    Schema.decodeUnknownSync(Schema.Array(Schema.toCodecJson(item)))(answers),
  );

it("says of each what decides it", () => {
  const [page] = exampleAnswers["/clan-pages"] as ReadonlyArray<object>;
  const [wrong] = exampleAnswers["/discrepancies"] as ReadonlyArray<object>;
  const holder = { username: "Ex Old", updatedAt: "1969-01-01 12:00:00" };
  const entries = entriesOf(
    {
      names: read(NameClaim, [
        nameClaim("Ex Iron", "Ex Old"),
        nameClaim("Ex Free", "Free", {
          wantedName: { name: "Free", holder: null },
        }),
        nameClaim("Ex Late", "Ex Old", {
          wantedName: {
            name: "Ex Old",
            holder: { ...holder, idleDays: 0, isStale: false },
          },
        }),
      ]),
      claims: read(Candidate, [
        candidate,
        { ...candidate, clanName: "Other", owner: null, memberCount: 1 },
        { ...candidate, clanName: "Blocked", isClanBlocked: true },
        { ...candidate, clanName: "Left", isGameOwner: false },
        { ...candidate, clanName: "Only has the rank", claim: null },
      ]),
      pages: read(SentPage, [
        page,
        { ...page, clanName: "Other", sponsor: null },
        { ...page, clanName: "Blocked", isClanBlocked: true },
        { ...page, clanName: "Empty", links: {} },
      ]),
      refused: read(RefusedProfile, exampleAnswers["/bans/refused"]),
      items: read(ListedDiscrepancy, [
        wrong,
        { ...wrong, username: "Ex Bug", otherItemIds: [] },
      ]),
    },
    [],
  );
  assert.deepStrictEqual(
    Object.fromEntries(entries.map(({ fact, text }) => [text, fact])),
    {
      "Ex Iron wants the name Ex Old": "Ex Old has it, last here 364 days ago",
      "Ex Free wants the name Free": "Nobody has it",
      "Ex Late wants the name Ex Old":
        "Ex Old has it, last here 1 January 1969",
      "Ex Claimer claims The Pax": "Ex Owner owns it now, 5 members",
      "Ex Claimer claims Other": "Nobody owns it now, 1 member",
      "The Pax has a new page": "Clan supporter on Patreon.",
      "Other has a new page": "Nobody pays for it, so the page is hidden.",
      "Ex Refused was refused":
        "Many skills at exactly the XP of level 99, tried on 2 days",
      "Example has 2 wrong items": "Not our old bug: Abyssal whip",
      "Ex Bug has 2 wrong items":
        "All from an old bug of ours, so it can be fixed",
    },
  );
});

it("says what is double, and how often when that is the same for all", () => {
  const factOf = (...levels: ReadonlyArray<number>) => {
    const extra = levels.map((level, i) => ({
      id: `${i}`,
      type: "level_up",
      data: { name: "Fishing", level },
    }));
    const [player] = read(NameClaim, [nameClaim("Example", "Ex Old")]).value;
    const account = {
      ...player,
      bannedName: null,
      extra,
      latestAt: player?.updatedAt,
    } as DuplicatesAccount;
    return doubleEntriesOf([account])[0]?.fact;
  };
  assert.strictEqual(factOf(82), "Fishing 82 twice");
  assert.strictEqual(factOf(82, 82), "Fishing 82 3 times");
  assert.strictEqual(factOf(82, 83), "Fishing 82, Fishing 83 twice");
  assert.strictEqual(factOf(82, 82, 83), "Fishing 82, Fishing 83");
  assert.strictEqual(
    factOf(1, 2, 3, 4, 5),
    "Fishing 1, Fishing 2, Fishing 3 and 2 more twice",
  );
});
