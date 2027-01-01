import { Array, Order } from "effect";
import { AsyncResult } from "effect/reactivity";

import { FAKE_SIGNS } from "@runeprofile/runescape";
import { formatRelativeTime } from "@runeprofile/ui/dates";
import { plural } from "@runeprofile/ui/numbers";

import type { WantedName } from "../accounts/account.ts";
import { knownAs } from "../accounts/known-as.ts";
import { describeActivity } from "../activities/describe-activity.ts";
import type { Failure } from "../api/api-error.ts";
import { toSecond } from "../api/timestamp.ts";
import type { RefusedProfile } from "../bans/bans-api.ts";
import { ListRefusedProfiles } from "../bans/queries.ts";
import type { Candidate } from "../clan-owners/clan-owners-api.ts";
import { ListClanClaims } from "../clan-owners/queries.ts";
import type { SentPage } from "../clan-pages/clan-pages-api.ts";
import { ListClanPages } from "../clan-pages/queries.ts";
import { supportText } from "../clan-pages/support-text.ts";
import { someOf } from "../components/some-of.ts";
import type { ListedDiscrepancy } from "../discrepancies/discrepancies-api.ts";
import { keyOf } from "../discrepancies/handle-many.ts";
import { ListDiscrepancies } from "../discrepancies/queries.ts";
import type { DuplicatesAccount } from "../duplicates/duplicates-api.ts";
import { itemName } from "../items/item-name.ts";
import { daysAgo } from "../names/days-ago.ts";
import type { NameClaim } from "../names/names-api.ts";
import { ListNameClaims } from "../names/queries.ts";
import {
  isClaimWaiting,
  isPageWaiting,
  isRefusalWaiting,
} from "./is-waiting.ts";

type Subject =
  | { readonly queue: "names"; readonly of: NameClaim }
  | { readonly queue: "clan-claims"; readonly of: Candidate }
  | { readonly queue: "clan-pages"; readonly of: SentPage }
  | { readonly queue: "refused"; readonly of: RefusedProfile }
  | { readonly queue: "items"; readonly of: ListedDiscrepancy }
  | { readonly queue: "activities"; readonly of: DuplicatesAccount };

/** Something that waits for a decision. */
export type Entry = Subject & {
  /** For the address, so with a name in it and no account id. */
  readonly id: string;
  readonly text: string;
  /** What decides it, as far as that is known without opening it. */
  readonly fact: string;
  readonly time: string;
};

const none = () => ({});

/** Who shows what waits asks for all of it. */
export const waitingQueries = {
  names: { query: ListNameClaims, args: none },
  claims: { query: ListClanClaims, args: none },
  pages: { query: ListClanPages, args: none },
  refused: { query: ListRefusedProfiles, args: none },
  items: { query: ListDiscrepancies, args: none },
};

type Listed<A> = AsyncResult.AsyncResult<ReadonlyArray<A>, Failure>;

export interface Found {
  readonly names: Listed<NameClaim>;
  readonly claims: Listed<Candidate>;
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

const holderText = ({ holder }: WantedName): string =>
  holder === null
    ? "Nobody has it"
    : `${holder.username} has it, last here ${
        holder.idleDays === 0
          ? formatRelativeTime(holder.updatedAt)
          : daysAgo(holder.idleDays)
      }`;

/** What is there more than once, and how often when that is the same for all. */
const doubleText = ({ extra }: DuplicatesAccount): string => {
  const names = Array.dedupe(extra.map((one) => describeActivity(one).short));
  const times = extra.length / names.length + 1;
  const isEven = names.length === 1 || times === 2;
  return `${someOf(names)}${isEven ? ` ${times === 2 ? "twice" : `${times} times`}` : ""}`;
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
      fact: holderText(of.wantedName),
      time: of.updatedAt,
    })),
    ...valueOf(found.claims)
      .filter(isClaimWaiting)
      .map((of) => ({
        queue: "clan-claims" as const,
        of,
        id: `${of.clanName} by ${knownAs(of)}`,
        text: `${knownAs(of)} claims ${of.clanName}`,
        fact: `${of.owner === null ? "Nobody" : knownAs(of.owner)} owns it now, ${plural(of.memberCount, "member")}`,
        time: of.claim?.createdAt ?? of.updatedAt,
      })),
    ...valueOf(found.pages)
      .filter(isPageWaiting)
      .map((of) => ({
        queue: "clan-pages" as const,
        of,
        id: of.clanName,
        text: of.isChange
          ? `${of.clanName} changed its page`
          : `${of.clanName} has a new page`,
        fact: supportText(of),
        time: of.updatedAt,
      })),
    ...valueOf(found.refused)
      .filter(isRefusalWaiting)
      .map((of) => ({
        queue: "refused" as const,
        of,
        id: of.username,
        text: `${of.username} was refused`,
        fact: `${of.sign === null ? "Not from the real game" : FAKE_SIGNS[of.sign]}, tried on ${plural(of.days, "day")}`,
        time: of.lastRefusedAt,
      })),
    ...valueOf(found.items)
      .filter((of) => !handledItems.includes(keyOf(of)))
      .map((of) => ({
        queue: "items" as const,
        of,
        id: of.username,
        text: `${of.username} has ${plural(of.itemCount, "wrong item")}`,
        fact:
          of.otherItemIds.length === 0
            ? "All from an old bug of ours, so it can be fixed"
            : `Not our old bug: ${someOf(of.otherItemIds.map(itemName))}`,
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
      text: `${knownAs(of)} has ${plural(of.extra.length, "double activity", "double activities")}`,
      fact: doubleText(of),
      time: of.latestAt,
    })),
  );
