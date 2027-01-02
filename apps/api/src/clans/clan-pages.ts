import { Cause, Context, Effect, Layer, Option, Predicate } from "effect";

import type { ClanCustomization } from "@runeprofile/contract/site/customize";
import {
  AccountNotFound,
  ClanPageBlocked,
  ClanPageElsewhere,
  ClanSupportRequired,
  InvalidImage,
  NotClanEditor,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import type { ClanLinks, ClanPage } from "@runeprofile/domain/clan";
import {
  CLAN_IMAGES,
  type ClanImageKind,
} from "@runeprofile/runescape/clan-page";

import { OwnerNews } from "../owner-news/owner-news.ts";
import { runInBackground } from "../platform/background.ts";
import { Bucket } from "../platform/bucket.ts";
import { Kv } from "../platform/kv.ts";
import * as Transactions from "../platform/transactions.ts";
import * as PlayersSql from "../players/players-sql.ts";
import * as SupportersSql from "../supporters/supporters-sql.ts";
import { ClanAccess } from "./clan-access.ts";
import {
  clanImageKey,
  isValidClanImage,
  removeClanImages,
} from "./clan-images.ts";
import * as ClanPagesSql from "./clan-pages-sql.ts";

type Customization = Omit<ClanCustomization, "management">;
type Image = { readonly bytes: Uint8Array };

export interface ClanPageChanges {
  readonly links: ClanLinks;
  /** Null takes it off. Left out, it stays. */
  readonly logo?: Image | null;
  readonly banner?: Image | null;
  /** Away from the other profile that the Patreon covers the page of. */
  readonly moves: boolean;
}

const toPage = ({ logo, banner, links }: ClanPage): ClanPage => ({
  logo,
  banner,
  links,
});

const EXTENSIONS = { logo: "png", banner: "jpg" };

/** The page of a clan, which its owner and staff look after together. */
export class ClanPages extends Context.Service<
  ClanPages,
  {
    /** What they see about it themselves. */
    readonly customization: (
      id: AccountId,
    ) => Effect.Effect<Customization, AccountNotFound>;
    /**
     * The first time for a clan, and for each owner it gets, we have to approve
     * it. After that, changes show right away.
     */
    readonly save: (
      id: AccountId,
      changes: ClanPageChanges,
    ) => Effect.Effect<
      void,
      | AccountNotFound
      | ClanSupportRequired
      | NotClanEditor
      | ClanPageBlocked
      | ClanPageElsewhere
      | InvalidImage
    >;
    /** Of the pages that we have to approve, and never heard of. */
    readonly tellOfWaiting: Effect.Effect<void>;
  }
>()("runeprofile/ClanPages") {
  static readonly layer = Layer.effect(
    ClanPages,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* ClanPagesSql.make;
      const access = yield* ClanAccess;
      const supportersQueries = yield* SupportersSql.make;
      const playersQueries = yield* PlayersSql.make;
      const bucket = yield* Bucket;
      const ownerNews = yield* OwnerNews;
      const kv = yield* Kv;

      const toldKey = (id: number) => `clan-page-told:page ${id}`;

      /** When our Discord is down we hear it later. */
      const tell = Effect.fnUntraced(function* ({
        id,
        clanName,
        username,
      }: ClanPagesSql.WaitingPage) {
        if (yield* ownerNews.clanReview(clanName, username)) {
          yield* kv.mark(toldKey(id), "yes", { expiresIn: "90 days" });
        }
      });

      const tellOnce = Effect.fnUntraced(function* (
        page: ClanPagesSql.WaitingPage,
      ) {
        const told = yield* kv.getText(toldKey(page.id));
        if (Option.isNone(told)) yield* tell(page);
      });

      const tellOfWaiting = Effect.gen(function* () {
        for (const page of yield* queries.findWaiting()) {
          yield* tellOnce(page).pipe(
            // The other pages go on. This one is told again in an hour.
            Effect.catch((error) =>
              Effect.logError(
                "Remembering a clan page failed",
                Cause.fail(error),
              ),
            ),
          );
        }
      }).pipe(Effect.orDie, Effect.withSpan("ClanPages.tellOfWaiting"));

      const findEditor = Effect.fnUntraced(function* (id: AccountId) {
        const editor = yield* queries.findEditor(id);
        return yield* Option.match(editor, {
          onNone: () => new AccountNotFound(),
          onSome: Effect.succeed,
        });
      });

      const customization = Effect.fn("ClanPages.customization")(function* (
        id: AccountId,
      ) {
        const editor = yield* findEditor(id);
        const { username, clanName, role, sharedBy, patreon } = editor;
        const { page, waiting } = editor;
        return {
          username,
          clan:
            clanName === null
              ? null
              : { name: clanName, canEdit: role !== null },
          hasClanPerks:
            sharedBy !== null || editor.paidBy !== null || editor.hasFreePerks,
          isCovered: page?.isCovered ?? true,
          sharedBy,
          elsewhere: editor.elsewhere,
          patreon,
          status: page?.status ?? null,
          page: page ? toPage(page) : { logo: null, banner: null, links: {} },
          waiting: waiting && toPage(waiting),
        };
      });

      /** Whoever may change the page of their clan, as they are right now. */
      const checkEditor = Effect.fnUntraced(function* (
        id: AccountId,
        { moves }: ClanPageChanges,
      ) {
        const editor = yield* findEditor(id);
        const { role, sharedBy, paidBy, page } = editor;
        if (role === null) return yield* new NotClanEditor();
        if (page?.status === "blocked") return yield* new ClanPageBlocked();
        if (sharedBy === null && paidBy === null && !editor.hasFreePerks) {
          return yield* new ClanSupportRequired();
        }
        if (editor.elsewhere !== null && !moves) {
          return yield* new ClanPageElsewhere();
        }
        return editor;
      });

      const toUpload = Effect.fnUntraced(function* (
        kind: ClanImageKind,
        { bytes }: Image,
      ) {
        if (!isValidClanImage(kind, bytes)) return yield* new InvalidImage();
        const id = yield* Effect.sync(() => crypto.randomUUID());
        const { type } = CLAN_IMAGES[kind];
        return { name: `${id}.${EXTENSIONS[kind]}`, bytes, contentType: type };
      });

      const removeUnused = Effect.fnUntraced(function* (
        names: ReadonlyArray<string | null | undefined>,
      ) {
        const unused = yield* queries.findUnused(
          names.filter(Predicate.isNotNullish),
        );
        yield* removeClanImages(
          bucket,
          unused.map(({ image }) => image),
        );
      });

      const save = Effect.fn("ClanPages.save")(function* (
        accountId: AccountId,
        changes: ClanPageChanges,
      ) {
        yield* checkEditor(accountId, changes);
        const logo = changes.logo && (yield* toUpload("logo", changes.logo));
        const banner =
          changes.banner && (yield* toUpload("banner", changes.banner));
        const uploads = [logo, banner].filter(Predicate.isNotNullish);
        const change = {
          links: changes.links,
          ...(logo !== undefined && { logo: logo && logo.name }),
          ...(banner !== undefined && { banner: banner && banner.name }),
        };

        const saved = yield* Effect.forEach(
          uploads,
          ({ name, ...file }) => bucket.put(clanImageKey(name), file),
          { concurrency: "unbounded", discard: true },
        ).pipe(
          Effect.orDie,
          Effect.andThen(
            transaction(
              Effect.gen(function* () {
                const mandate = yield* access.lock(accountId);
                if (Option.isNone(mandate)) return yield* new NotClanEditor();
                const { clanId, clanName } = mandate.value;
                const { paidBy } = yield* findEditor(accountId);
                if (paidBy !== null) {
                  yield* supportersQueries.lockPatreon(paidBy);
                }
                // Another save, or a sync in which they left the clan.
                yield* playersQueries.lock(accountId);
                const editor = yield* checkEditor(accountId, changes);
                if (editor.paidBy !== null) {
                  yield* queries.releaseOthers({
                    clanId,
                    patreonUserId: editor.paidBy,
                  });
                }
                if (editor.sharedBy === null) {
                  yield* queries.savePayer({
                    clanId,
                    sponsorId: accountId,
                    patreonUserId: editor.paidBy,
                  });
                }

                const { username, page, waiting } = editor;
                const needsApproval =
                  page?.status === "approved" && !page.isOfThisOwner;
                const before = waiting ?? (needsApproval ? null : page);
                if (before !== null) {
                  yield* queries.change({ id: before.id, change });
                  return { before, added: null };
                }
                const { id } = yield* queries.add({
                  logo: page?.logo ?? null,
                  banner: page?.banner ?? null,
                  ...change,
                  clanId,
                });
                return { before, added: { id, clanId, clanName, username } };
              }),
            ),
          ),
          // It can be saved after all, when it took too long.
          Effect.onError(() => removeUnused([logo?.name, banner?.name])),
        );

        yield* runInBackground(
          "Removing clan images",
          removeUnused([
            logo === undefined ? null : saved.before?.logo,
            banner === undefined ? null : saved.before?.banner,
          ]),
        );
        // Not for each change that they make while it waits.
        if (saved.added !== null) {
          yield* runInBackground("Telling of a clan page", tell(saved.added));
        }
      });

      return ClanPages.of({ customization, save, tellOfWaiting });
    }),
  );
}
