import { Schema } from "effect";
import {
  HttpApiEndpoint,
  HttpApiError,
  HttpApiGroup,
  HttpApiSchema,
} from "effect/http-api";
import { Query } from "effect/ui";

import { StoredAccountType } from "@runeprofile/domain/account";
import { ClanPage, ClanPageStatus } from "@runeprofile/domain/clan";
import { SupportTier } from "@runeprofile/domain/perks";

import { NotDone } from "../api/not-done.ts";
import { Timestamp } from "../api/timestamp.ts";

export const ClanPagesTag = Query.Tag("clan-pages");

/** Whoever pays for the page of a clan. It only shows while they do. */
const Sponsor = Schema.Struct({
  username: Schema.String,
  bannedName: Schema.NullOr(Schema.String),
  accountType: StoredAccountType,
  isInClan: Schema.Boolean,
  hasFreeClanPerks: Schema.Boolean,
  patreonTier: Schema.NullOr(SupportTier),
  /** Theirs pays for this page, and not for the one of another clan. */
  isPatreonForThis: Schema.Boolean,
});

/** What the owner or staff of a clan put on its page. */
export const SentPage = Schema.Struct({
  ...ClanPage.fields,
  id: Schema.Int,
  clanId: Schema.Int,
  clanName: Schema.String,
  isClanBlocked: Schema.Boolean,
  status: ClanPageStatus,
  /** An approved one shows for as long as this waits. */
  isChange: Schema.Boolean,
  updatedAt: Timestamp,
  memberCount: Schema.Finite,
  owner: Schema.NullOr(
    Schema.Struct({
      username: Schema.String,
      bannedName: Schema.NullOr(Schema.String),
      accountType: StoredAccountType,
    }),
  ),
  staffCount: Schema.Finite,
  sponsor: Schema.NullOr(Sponsor),
});
export interface SentPage extends Schema.Schema.Type<typeof SentPage> {}

/** The version that the admin saw. */
export const SeenPage = Schema.Struct({
  id: Schema.Int,
  clanId: Schema.Int,
  clanName: Schema.String,
  status: ClanPageStatus,
  updatedAt: Timestamp,
});
export interface SeenPage extends Schema.Schema.Type<typeof SeenPage> {}

const ImageFile = Schema.String.check(
  Schema.isPattern(/^[0-9a-f-]{36}\.(png|jpg)$/),
);

const success = HttpApiSchema.NoContent;

export class ClanPagesApi extends HttpApiGroup.make("clanPages")
  .add(
    /** The ones that wait first. None of clans that lost their name. */
    HttpApiEndpoint.get("list", "/", { success: Schema.Array(SentPage) }),
    /** A logo or a banner, as `SentPage` names it. */
    HttpApiEndpoint.get("image", "/images/:file", {
      params: { file: ImageFile },
      success: HttpApiSchema.StreamUint8Array(),
      error: HttpApiError.NotFound,
    }),
    /** Once for each owner of a clan: later changes show right away. */
    HttpApiEndpoint.post("approve", "/approve", {
      payload: SeenPage,
      success,
      error: NotDone,
    }),
    /**
     * A change just goes, and what shows stays. Otherwise this takes everything
     * off the page, and stops the clan from changing it.
     */
    HttpApiEndpoint.post("block", "/block", {
      payload: SeenPage,
      success,
      error: NotDone,
    }),
    /** They can make a new one. It has to be approved again. */
    HttpApiEndpoint.post("unblock", "/unblock", {
      payload: SeenPage,
      success,
      error: NotDone,
    }),
  )
  .prefix("/clan-pages") {}
