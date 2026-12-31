import { assert, it } from "@effect/vitest";
import { AsyncResult } from "effect/reactivity";

import { Timestamp } from "../api/timestamp.ts";
import type { RefusedProfile } from "../bans/bans-api.ts";
import { accountIdOf } from "../testing/rows.ts";
import { entriesOf } from "./entries.ts";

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
      pages: nothing,
      items: nothing,
      activities: nothing,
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
