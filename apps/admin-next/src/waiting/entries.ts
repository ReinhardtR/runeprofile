import { Array, Order } from "effect";
import { AsyncResult } from "effect/reactivity";

import { knownAs } from "../accounts/known-as.ts";
import type { Failure } from "../api/api-error.ts";
import { toSecond } from "../api/timestamp.ts";
import type { RefusedProfile } from "../bans/bans-api.ts";
import { ListRefusedProfiles } from "../bans/queries.ts";
import type { SentPage } from "../clan-pages/clan-pages-api.ts";
import { ListClanPages } from "../clan-pages/queries.ts";
import type { ListedDiscrepancy } from "../discrepancies/discrepancies-api.ts";
import { keyOf } from "../discrepancies/handle-many.ts";
import { ListDiscrepancies } from "../discrepancies/queries.ts";
import type { DuplicatesAccount } from "../duplicates/duplicates-api.ts";
import { FindDuplicateAccounts } from "../duplicates/queries.ts";
import type { NameClaim } from "../names/names-api.ts";
import { ListNameClaims } from "../names/queries.ts";

type Subject =
  | { readonly queue: "names"; readonly of: NameClaim }
  | { readonly queue: "clan-pages"; readonly of: SentPage }
  | { readonly queue: "refused"; readonly of: RefusedProfile }
  | { readonly queue: "items"; readonly of: ListedDiscrepancy }
  | { readonly queue: "activities"; readonly of: DuplicatesAccount };

/** Something that waits for a decision. */
export type Entry = Subject & {
  /** For the address, so with a name in it and no account id. */
  readonly id: string;
  readonly text: string;
  readonly time: string;
};

const none = () => ({});

/** Who shows what waits asks for all of it. */
export const waitingQueries = {
  names: { query: ListNameClaims, args: none },
  pages: { query: ListClanPages, args: none },
  refused: { query: ListRefusedProfiles, args: none },
  items: { query: ListDiscrepancies, args: none },
};

export const doubleSince = (since: "ever" | undefined) => ({
  payload: { isRecent: since === undefined },
});

export const DoubleQuery = FindDuplicateAccounts;

type Listed<A> = AsyncResult.AsyncResult<ReadonlyArray<A>, Failure>;

export interface Found {
  readonly names: Listed<NameClaim>;
  readonly pages: Listed<SentPage>;
  readonly refused: Listed<RefusedProfile>;
  readonly items: Listed<ListedDiscrepancy>;
  readonly activities: Listed<DuplicatesAccount>;
}

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

const valueOf = <A>(listed: Listed<A>): ReadonlyArray<A> =>
  AsyncResult.isSuccess(listed) ? listed.value : [];

const newestFirst = Order.mapInput(
  Order.flip(Order.String),
  ({ time }: Entry) => toSecond(time),
);

/** Newest first. Two people can be refused with the same name. */
export const entriesOf = (
  found: Found,
  /** The list of wrong items can still have these for a minute. */
  handledItems: ReadonlyArray<string>,
): ReadonlyArray<Entry> => {
  const entries: ReadonlyArray<Entry> = [
    ...valueOf(found.names).map((of) => ({
      queue: "names" as const,
      of,
      id: of.username,
      text: `${of.username} wants the name ${of.wantedName.name}`,
      time: of.updatedAt,
    })),
    ...valueOf(found.pages)
      .filter(({ status }) => status === "pending")
      .map((of) => ({
        queue: "clan-pages" as const,
        of,
        id: `${of.clanName} by ${knownAs(of)}`,
        text: `${of.clanName} has a new page`,
        time: of.updatedAt,
      })),
    ...valueOf(found.refused)
      .filter(({ isAllowed }) => !isAllowed)
      .map((of) => ({
        queue: "refused" as const,
        of,
        id: of.username,
        text: `A new profile was refused: ${of.username}`,
        time: of.lastRefusedAt,
      })),
    ...valueOf(found.items)
      .filter((of) => !handledItems.includes(keyOf(of)))
      .map((of) => ({
        queue: "items" as const,
        of,
        id: of.username,
        text: `${of.username} has ${plural(of.toRemove + of.toChange, "wrong item", "wrong items")}`,
        time: of.detectedAt,
      })),
    ...valueOf(found.activities).map((of) => ({
      queue: "activities" as const,
      of,
      id: knownAs(of),
      text: `${knownAs(of)} has ${plural(of.extra, "activity", "activities")} too many`,
      time: of.latestAt,
    })),
  ];
  const times = new Map<string, number>();
  return Array.sort(entries, newestFirst).map((entry) => {
    const id = `${entry.queue}: ${entry.id}`;
    const time = (times.get(id) ?? 0) + 1;
    times.set(id, time);
    return { ...entry, id: time === 1 ? id : `${id} (${time})` };
  });
};
