import { Schema } from "effect";
import {
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
} from "effect/http-api";
import { Query } from "effect/ui";

import { AccountId, StoredAccountType } from "@runeprofile/domain/account";
import { ClanPage, ClanPageStatus } from "@runeprofile/domain/clan";
import { SupportTier } from "@runeprofile/domain/perks";

import { NotDone } from "../api/not-done.ts";
import { Timestamp } from "../api/timestamp.ts";

export const ClanPagesTag = Query.Tag("clan-pages");

/** What someone wants on the page of a clan, and whether they may. */
export const SentPage = Schema.Struct({
  ...ClanPage.fields,
  accountId: AccountId,
  username: Schema.String,
  bannedName: Schema.NullOr(Schema.String),
  accountType: StoredAccountType,
  clanName: Schema.String,
  status: ClanPageStatus,
  updatedAt: Timestamp,
  lastSyncedAt: Timestamp,
  isInClan: Schema.Boolean,
  isOwner: Schema.Boolean,
  isClanEditor: Schema.Boolean,
  patreonTier: Schema.NullOr(SupportTier),
  hasPatreonClanPage: Schema.Boolean,
  hasFreeClanPerks: Schema.Boolean,
  memberCount: Schema.Finite,
  /** Whose version is approved now, if it isn't this one. */
  replaces: Schema.NullOr(Schema.String),
  /**
   * Their plugins say so. An owner who stopped playing still counts, and
   * someone can make it up.
   */
  otherOwners: Schema.Array(Schema.String),
});
export interface SentPage extends Schema.Schema.Type<typeof SentPage> {}

/** The version that the admin saw. */
export const SeenPage = Schema.Struct({
  accountId: AccountId,
  clanName: Schema.String,
  updatedAt: Timestamp,
});
export interface SeenPage extends Schema.Schema.Type<typeof SeenPage> {}

const ImageFile = Schema.String.check(
  Schema.isPattern(/^[0-9a-f-]{36}\.(png|jpg)$/),
);

const success = HttpApiSchema.NoContent;

export class ClanPagesApi extends HttpApiGroup.make("clanPages")
  .add(
    /** The ones that wait first. */
    HttpApiEndpoint.get("list", "/", { success: Schema.Array(SentPage) }),
    /** A logo or a banner, as `SentPage` names it. */
    HttpApiEndpoint.get("image", "/images/:file", {
      params: { file: ImageFile },
      success: HttpApiSchema.StreamUint8Array(),
      error: HttpApiError.NotFound,
    }),
    /** A clan has one page, so this replaces another one, which is kept. */
    HttpApiEndpoint.post("approve", "/approve", {
      payload: SeenPage,
      success,
      error: NotDone,
    }),
    /** Takes everything off it, and stops them from changing it. */
    HttpApiEndpoint.post("block", "/block", {
      payload: SeenPage,
      success,
      error: NotDone,
    }),
    /** They can change it again. It still has to be approved. */
    HttpApiEndpoint.post("unblock", "/unblock", {
      payload: Schema.Struct({ accountId: AccountId }),
      success,
      error: NotDone,
    }),
  )
  .prefix("/clan-pages") {}
