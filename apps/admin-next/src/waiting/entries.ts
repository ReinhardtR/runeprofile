import { Array, Order } from "effect";
import { AsyncResult } from "effect/reactivity";

import { plural } from "@runeprofile/ui/numbers";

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

type Listed<A> = AsyncResult.AsyncResult<ReadonlyArray<A>, Failure>;

export interface Found {
  readonly names: Listed<NameClaim>;
  readonly pages: Listed<SentPage>;
  readonly refused: Listed<RefusedProfile>;
  readonly items: Listed<ListedDiscrepancy>;
}

const valueOf = <A>(listed: Listed<A>): ReadonlyArray<A> =>
  AsyncResult.isSuccess(listed) ? listed.value : [];

const newestFirst = Order.mapInput(
  Order.flip(Order.String),
  ({ time }: Entry) => toSecond(time),
);

/** Two people can be refused with the same name. */
const withOwnIds = (entries: ReadonlyArray<Entry>): ReadonlyArray<Entry> => {
  const times = new Map<string, number>();
  return entries.map((entry) => {
    const id = `${entry.queue}: ${entry.id}`;
    const time = (times.get(id) ?? 0) + 1;
    times.set(id, time);
    return { ...entry, id: time === 1 ? id : `${id} (${time})` };
  });
};

/** What waits, newest first. Only a search finds what is double. */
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
        text: `${of.username} has ${plural(of.toRemove + of.toChange, "wrong item")}`,
        time: of.detectedAt,
      })),
  ];
  return withOwnIds(Array.sort(entries, newestFirst));
};

/** In the order that the search found them. */
export const doubleEntriesOf = (
  accounts: ReadonlyArray<DuplicatesAccount>,
): ReadonlyArray<Entry> =>
  withOwnIds(
    accounts.map((of) => ({
      queue: "activities" as const,
      of,
      id: knownAs(of),
      text: `${knownAs(of)} has ${plural(of.extraIds.length, "double activity", "double activities")}`,
      time: of.latestAt,
    })),
  );
