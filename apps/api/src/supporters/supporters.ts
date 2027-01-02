import { Context, Effect, Layer, Option } from "effect";

import type {
  ConnectPatreonResult,
  Customization,
} from "@runeprofile/contract/site/customize";
import {
  AccountNotFound,
  type PatreonError,
  PatreonStateMismatch,
  SupportRequired,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import {
  type Cosmetics,
  type SupportTier,
  badgeOf,
} from "@runeprofile/domain/perks";
import { MAX_PATREON_PROFILES } from "@runeprofile/runescape/cosmetics";

import { ShareImages } from "../models/share-images.ts";
import type { KvError } from "../platform/kv.ts";
import * as Transactions from "../platform/transactions.ts";
import { Patreon, type PatreonEvent, type Patron } from "./patreon.ts";
import * as SupporterNews from "./supporter-news.ts";
import * as SupportersSql from "./supporters-sql.ts";

/** Who supports us, and what that gives their profile. */
export class Supporters extends Context.Service<
  Supporters,
  {
    readonly customization: (
      id: AccountId,
    ) => Effect.Effect<Customization, AccountNotFound>;
    readonly saveLook: (
      id: AccountId,
      look: Cosmetics,
    ) => Effect.Effect<Customization, SupportRequired | AccountNotFound>;
    /** Puts a Patreon on a profile, when it isn't on too many already. */
    readonly connect: (
      id: AccountId,
      patron: Patron,
    ) => Effect.Effect<ConnectPatreonResult, AccountNotFound>;
    /** The same, but takes it off the profile with this name for it. */
    readonly replace: (
      id: AccountId,
      userId: string,
      replaced: string,
    ) => Effect.Effect<
      ConnectPatreonResult,
      PatreonStateMismatch | AccountNotFound
    >;
    readonly disconnect: (
      id: AccountId,
    ) => Effect.Effect<Customization, AccountNotFound>;
    /** Whether it changed anything here. */
    readonly applyEvent: (event: PatreonEvent) => Effect.Effect<boolean>;
    /**
     * Compares every profile to Patreon, for when we missed an event. Trouble there
     * never takes away what someone has.
     */
    readonly compareWithPatreon: Effect.Effect<void, PatreonError | KvError>;
  }
>()("runeprofile/Supporters") {
  static readonly layer = Layer.effect(
    Supporters,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* SupportersSql.make;
      const patreon = yield* Patreon;
      const shareImages = yield* ShareImages;
      const supporterNews = yield* SupporterNews.make;

      const customization = Effect.fn("Supporters.customization")(function* (
        id: AccountId,
      ) {
        const found = yield* queries.find(id);
        if (Option.isNone(found)) return yield* new AccountNotFound();
        const { username, support, patreon } = found.value;
        return {
          username,
          badge: support && badgeOf(support),
          cosmetics: support?.cosmetics ?? {},
          patreon,
        };
      });

      /** Links that are shared show the new look right away too. */
      const showChange = Effect.fnUntraced(function* (id: AccountId) {
        const changed = yield* customization(id);
        yield* shareImages.purge(changed.username);
        return changed;
      });

      const saveLook = Effect.fn("Supporters.saveLook")(function* (
        accountId: AccountId,
        look: Cosmetics,
      ) {
        const saved = yield* queries.saveLook({ accountId, look });
        if (Option.isNone(saved)) return yield* new SupportRequired();
        return yield* showChange(accountId);
      });

      /** For a transaction that has the Patreon locked. */
      const putPatreonOn = Effect.fnUntraced(function* (
        accountId: AccountId,
        userId: string,
        tier: SupportTier | null,
        others: ReadonlyArray<SupportersSql.PatreonProfile>,
      ) {
        const own = yield* queries.findOwn(accountId);
        // Deleted while Patreon was answering.
        if (Option.isNone(own)) return yield* new AccountNotFound();
        const { clanToCover, userId: before } = own.value;
        // What the one from before paid for doesn't show by this one.
        if (before !== null && before !== userId) {
          yield* queries.disconnect(accountId);
        }
        yield* queries.connect({ accountId, userId, tier });
        // A clan page from before comes back, unless another profile has one.
        const isFree = !others.some(({ hasClanPage }) => hasClanPage);
        if (clanToCover !== null && isFree) {
          yield* queries.coverClanPage({ clanId: clanToCover, userId });
        }
        return { replaceOneOf: null, isNew: before !== userId };
      });

      const askWhichToReplace = (
        others: ReadonlyArray<SupportersSql.PatreonProfile>,
      ) => ({
        replaceOneOf: others.map(({ username }) => username),
        isNew: false,
      });

      const showOutcome = Effect.fnUntraced(function* (
        accountId: AccountId,
        userId: string,
        {
          replaceOneOf,
          isNew,
        }: Omit<ConnectPatreonResult, "customization"> & {
          readonly isNew: boolean;
        },
      ) {
        const changed = yield* showChange(accountId);
        if (isNew) {
          const { username, patreon } = changed;
          const tier = patreon?.tier ?? null;
          yield* supporterNews.patreonConnected({
            accountId,
            username,
            userId,
            tier,
          });
        }
        return { customization: changed, replaceOneOf };
      });

      const tellOfNewSupporters = (
        userId: string,
        tier: SupportTier | null,
        profiles: ReadonlyArray<SupportersSql.NewSupporter>,
      ) =>
        tier === null
          ? Effect.void
          : Effect.forEach(
              profiles,
              (profile) =>
                supporterNews.newSupporter({ ...profile, userId, tier }),
              { discard: true },
            );

      const connect = Effect.fn("Supporters.connect")(function* (
        accountId: AccountId,
        { userId, tier }: Patron,
      ) {
        const { newSupporters, ...outcome } = yield* transaction(
          Effect.gen(function* () {
            yield* queries.lockClanOf(accountId);
            yield* queries.lockPatreon(userId);
            // Its other profiles too, as nothing we have is newer.
            const { newSupporters } = yield* queries.setTier({ userId, tier });
            const others = yield* queries.findOtherProfiles({
              accountId,
              userId,
            });
            const outcome =
              others.length < MAX_PATREON_PROFILES
                ? yield* putPatreonOn(accountId, userId, tier, others)
                : askWhichToReplace(others);
            return { ...outcome, newSupporters };
          }),
        );
        yield* tellOfNewSupporters(userId, tier, newSupporters);
        return yield* showOutcome(accountId, userId, outcome);
      });

      const replace = Effect.fn("Supporters.replace")(function* (
        accountId: AccountId,
        userId: string,
        name: string,
      ) {
        const { replaced, ...outcome } = yield* transaction(
          Effect.gen(function* () {
            yield* queries.lockClanOf(accountId);
            yield* queries.lockPatreon(userId);
            const others = yield* queries.findOtherProfiles({
              accountId,
              userId,
            });
            const [first] = others;
            // Taken off all of them meanwhile, so we can't know the tier.
            if (first === undefined) return yield* new PatreonStateMismatch();
            if (others.length < MAX_PATREON_PROFILES) {
              const done = yield* putPatreonOn(
                accountId,
                userId,
                first.tier,
                others,
              );
              return { ...done, replaced: null };
            }
            const replaced = others.find(({ username }) => username === name);
            if (!replaced)
              return { ...askWhichToReplace(others), replaced: null };
            yield* queries.disconnect(replaced.accountId);
            const kept = others.filter((other) => other !== replaced);
            const done = yield* putPatreonOn(
              accountId,
              userId,
              first.tier,
              kept,
            );
            return { ...done, replaced: replaced.username };
          }),
        );
        if (replaced !== null) yield* shareImages.purge(replaced);
        return yield* showOutcome(accountId, userId, outcome);
      });

      const disconnect = Effect.fn("Supporters.disconnect")(function* (
        id: AccountId,
      ) {
        yield* transaction(
          Effect.andThen(queries.lockClanOf(id), queries.disconnect(id)),
        );
        return yield* showChange(id);
      });

      /** Waits for who is connecting this Patreon, and is about to copy its tier. */
      const setTier = Effect.fnUntraced(function* (
        change: Parameters<typeof queries.setTier>[0],
      ) {
        const { userId, tier } = change;
        const { isChanged, newSupporters } = yield* transaction(
          Effect.andThen(queries.lockPatreon(userId), queries.setTier(change)),
        );
        yield* tellOfNewSupporters(userId, tier, newSupporters);
        return isChanged;
      });

      const applyEvent = Effect.fn("Supporters.applyEvent")(function* (
        event: PatreonEvent,
      ) {
        const { userId, tier, isNew } = event;
        const isChanged = yield* setTier({ userId, tier });
        if (isNew) yield* supporterNews.newMember(event);
        return isChanged;
      });

      const compareWithPatreon = Effect.gen(function* () {
        if (!patreon.isSetUp) return;
        // First, so nobody who connects meanwhile is judged by a list from
        // before they were a member.
        const connected = yield* queries.findConnected();
        const members = yield* patreon.allPatrons;
        const changes = yield* Effect.forEach(
          connected.flatMap(({ userId, tier: from }) => {
            const tier = members.get(userId) ?? null;
            return tier === from ? [] : [{ userId, tier, from }];
          }),
          setTier,
        );
        yield* Effect.logInfo("Checked who supports us", {
          members: members.size,
          connected: connected.length,
          changed: changes.filter(Boolean).length,
        });
      }).pipe(Effect.withSpan("Supporters.compareWithPatreon"));

      return Supporters.of({
        customization,
        saveLook,
        connect,
        replace,
        disconnect,
        applyEvent,
        compareWithPatreon,
      });
    }),
  );
}
