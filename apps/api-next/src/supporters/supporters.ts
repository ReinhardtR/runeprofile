import { Context, Effect, Layer, Option } from "effect";

import type {
  Connected,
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
import { OwnerNews } from "../owner-news/owner-news.ts";
import { Background } from "../platform/background.ts";
import type { KvError } from "../platform/kv.ts";
import * as Transactions from "../platform/transactions.ts";
import { Patreon, type Patron, type PatronNews } from "./patreon.ts";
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
    ) => Effect.Effect<Connected, AccountNotFound>;
    /** The same, but takes it off the profile with this name for it. */
    readonly replace: (
      id: AccountId,
      userId: string,
      replaced: string,
    ) => Effect.Effect<Connected, PatreonStateMismatch | AccountNotFound>;
    readonly disconnect: (
      id: AccountId,
    ) => Effect.Effect<Customization, AccountNotFound>;
    /** Whether it changed anything here. */
    readonly hear: (news: PatronNews) => Effect.Effect<boolean>;
    /**
     * Compares every profile to Patreon, for when we missed news. Trouble there
     * never takes away what someone has.
     */
    readonly check: Effect.Effect<void, PatreonError | KvError>;
  }
>()("runeprofile/Supporters") {
  static readonly layer = Layer.effect(
    Supporters,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* SupportersSql.make;
      const patreon = yield* Patreon;
      const shareImages = yield* ShareImages;
      const ownerNews = yield* OwnerNews;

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

      const purgeImage = Effect.fnUntraced(function* (username: string) {
        const background = yield* Background;
        yield* background.run(
          "Purging a share image",
          shareImages.purge(username),
        );
      });

      /** Links that are shared show the new look right away too. */
      const showChange = Effect.fnUntraced(function* (id: AccountId) {
        const changed = yield* customization(id);
        yield* purgeImage(changed.username);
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
      const put = Effect.fnUntraced(function* (
        accountId: AccountId,
        userId: string,
        tier: SupportTier | null,
        others: ReadonlyArray<SupportersSql.Other>,
      ) {
        const own = yield* queries.findOwn(accountId);
        // Deleted while Patreon was answering.
        if (Option.isNone(own)) return yield* new AccountNotFound();
        const { needsCover, userId: before } = own.value;
        yield* queries.connect({ accountId, userId, tier });
        // A clan page from before comes back, unless another profile has one.
        if (needsCover && !others.some(({ hasClanPage }) => hasClanPage)) {
          yield* queries.coverClanPage({ accountId, userId });
        }
        return { replaceOneOf: null, isNew: before !== userId };
      });

      const full = (others: ReadonlyArray<SupportersSql.Other>) => ({
        replaceOneOf: others.map(({ username }) => username),
        isNew: false,
      });

      const answer = Effect.fnUntraced(function* (
        id: AccountId,
        {
          replaceOneOf,
          isNew,
        }: Omit<Connected, "customization"> & {
          readonly isNew: boolean;
        },
      ) {
        const changed = yield* showChange(id);
        const tier = changed.patreon?.tier;
        // Not for free members, as anyone can be one.
        if (isNew && tier) {
          const background = yield* Background;
          yield* background.run(
            "Telling of a connected Patreon",
            ownerNews.patreonConnected(changed.username, tier),
          );
        }
        return { customization: changed, replaceOneOf };
      });

      const connect = Effect.fn("Supporters.connect")(function* (
        accountId: AccountId,
        { userId, tier }: Patron,
      ) {
        const outcome = yield* transaction(
          Effect.gen(function* () {
            yield* queries.lockPatreon(userId);
            // Its other profiles too, as nothing we have is newer.
            yield* queries.setTier({ userId, tier });
            const others = yield* queries.findOthers({ accountId, userId });
            return others.length < MAX_PATREON_PROFILES
              ? yield* put(accountId, userId, tier, others)
              : full(others);
          }),
        );
        return yield* answer(accountId, outcome);
      });

      const replace = Effect.fn("Supporters.replace")(function* (
        accountId: AccountId,
        userId: string,
        name: string,
      ) {
        const { replaced, ...outcome } = yield* transaction(
          Effect.gen(function* () {
            yield* queries.lockPatreon(userId);
            const others = yield* queries.findOthers({ accountId, userId });
            const [first] = others;
            // Taken off all of them meanwhile, so we can't know the tier.
            if (first === undefined) return yield* new PatreonStateMismatch();
            if (others.length < MAX_PATREON_PROFILES) {
              const done = yield* put(accountId, userId, first.tier, others);
              return { ...done, replaced: null };
            }
            const replaced = others.find(({ username }) => username === name);
            if (!replaced) return { ...full(others), replaced: null };
            yield* queries.disconnect(replaced.accountId);
            const kept = others.filter((other) => other !== replaced);
            const done = yield* put(accountId, userId, first.tier, kept);
            return { ...done, replaced: replaced.username };
          }),
        );
        if (replaced !== null) yield* purgeImage(replaced);
        return yield* answer(accountId, outcome);
      });

      const disconnect = Effect.fn("Supporters.disconnect")(function* (
        id: AccountId,
      ) {
        yield* queries.disconnect(id);
        return yield* showChange(id);
      });

      /** Waits for who is connecting this Patreon, and is about to copy its tier. */
      const setTier = (change: Parameters<typeof queries.setTier>[0]) =>
        transaction(
          Effect.andThen(
            queries.lockPatreon(change.userId),
            queries.setTier(change),
          ),
        );

      const hear = Effect.fn("Supporters.hear")(function* ({
        userId,
        tier,
        name,
        isNew,
      }: PatronNews) {
        const isChanged = yield* setTier({ userId, tier });
        if (isNew) {
          const background = yield* Background;
          yield* background.run(
            "Telling of a new member",
            ownerNews.newMember({ name, tier }),
          );
        }
        return isChanged;
      });

      const check = Effect.gen(function* () {
        if (!patreon.isSetUp) return;
        // First, so nobody who connects meanwhile is judged by a list from
        // before they were a member.
        const connected = yield* queries.findConnected();
        const members = yield* patreon.members;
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
      }).pipe(Effect.withSpan("Supporters.check"));

      return Supporters.of({
        customization,
        saveLook,
        connect,
        replace,
        disconnect,
        hear,
        check,
      });
    }),
  );
}
