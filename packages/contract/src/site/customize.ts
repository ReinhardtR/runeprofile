import { ByteSize, Effect, Schema, SchemaGetter } from "effect";
import { HttpIncomingMessage } from "effect/http";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import {
  ClanClaimStatus,
  ClanPage,
  ClanPageStatus,
  ClanRole,
  TypedClanLinks,
} from "@runeprofile/domain/clan";
import { Badge, Cosmetics, SupportTier } from "@runeprofile/domain/perks";

import { isStorable } from "../paging.ts";
import { RateLimitPolicy } from "../rate-limit-policy.ts";
import { TimeLimit, UPLOAD_TIME_LIMIT } from "../time-limit.ts";
import {
  AccountNotFound,
  Banned,
  ClanBlocked,
  ClanPageBlocked,
  ClanPageElsewhere,
  ClanStaffFull,
  ClanSupportRequired,
  ClanSyncGone,
  InvalidImage,
  LoginLinkExpired,
  NotClanEditor,
  NotClanMember,
  NotClanOwner,
  NotClanStaff,
  NotLoggedIn,
  OtherProfile,
  PatreonError,
  PatreonStateMismatch,
  SupportRequired,
  withCode,
} from "./errors.ts";
import { AccountIdParam } from "./players.ts";

/** The Patreon on a profile. */
export const PatreonConnection = Schema.Struct({
  /** Null for a free member. */
  tier: Schema.NullOr(SupportTier),
  /** The names of the other profiles it is on. */
  otherProfiles: Schema.Array(Schema.String),
});
export interface PatreonConnection extends Schema.Schema.Type<
  typeof PatreonConnection
> {}

/** What a player sees about their own profile. */
export const Customization = Schema.Struct({
  username: Schema.String,
  badge: Schema.NullOr(Badge),
  /** Kept when they stop supporting, though nobody else sees it then. */
  cosmetics: Cosmetics,
  patreon: Schema.NullOr(PatreonConnection),
});
export interface Customization extends Schema.Schema.Type<
  typeof Customization
> {}

export const ConnectPatreonResult = Schema.Struct({
  customization: Customization,
  /**
   * When the Patreon is on as many profiles as it can be. Nothing changed then:
   * one of these has to make room first.
   */
  replaceOneOf: Schema.NullOr(Schema.Array(Schema.String)),
});
export interface ConnectPatreonResult extends Schema.Schema.Type<
  typeof ConnectPatreonResult
> {}

export const ClanStaffMember = Schema.Struct({
  username: Schema.String,
  /** Without that they can't do anything until they are back. */
  isInClan: Schema.Boolean,
});

/** What a player sees about running the clan they are in. */
export const ClanManagement = Schema.Struct({
  role: Schema.NullOr(ClanRole),
  isBlocked: Schema.Boolean,
  /** They own it in the game, and didn't claim it yet. */
  canClaim: Schema.Boolean,
  /** What the clan that they claimed was called, when this looks like it. */
  renamedFrom: Schema.NullOr(Schema.String),
  /** While we have to look at their claim, or when we turned it down. */
  claim: Schema.NullOr(ClanClaimStatus),
  /**
   * Another clan here has the name that theirs seems to have now. We decide who
   * gets it. Meanwhile theirs keeps everything, under its old name.
   */
  isNameInUse: Schema.Boolean,
  /** Only for who has a role. */
  staff: Schema.Array(ClanStaffMember),
});
export interface ClanManagement extends Schema.Schema.Type<
  typeof ClanManagement
> {}

/** What a player sees about their clan and its page. */
export const ClanCustomization = Schema.Struct({
  username: Schema.String,
  clan: Schema.NullOr(
    Schema.Struct({ name: Schema.String, canEdit: Schema.Boolean }),
  ),
  hasClanPerks: Schema.Boolean,
  /** False when a saved page needs saving again before it can show. */
  isCovered: Schema.Boolean,
  /** Who else pays for the page already. */
  sharedBy: Schema.NullOr(Schema.String),
  /** The other profile that their Patreon covers the clan page of. */
  elsewhere: Schema.NullOr(Schema.String),
  patreon: Schema.NullOr(PatreonConnection),
  /** Null when the clan has none yet. */
  status: Schema.NullOr(ClanPageStatus),
  page: ClanPage,
  /**
   * A change that we have to approve first, as the clan has another owner since
   * we approved the page. Until then `page` keeps showing. Saving changes this
   * one while it waits.
   */
  waiting: Schema.NullOr(ClanPage),
  /** Null without a clan. */
  management: Schema.NullOr(ClanManagement),
});
export interface ClanCustomization extends Schema.Schema.Type<
  typeof ClanCustomization
> {}

const SyncedRank = Schema.Struct({
  rank: Schema.NullOr(Schema.Finite),
  icon: Schema.NullOr(Schema.Finite),
  title: Schema.NullOr(Schema.String),
});

/** What a list of members changes, or did. */
export const ClanSyncChanges = Schema.Struct({
  leavers: Schema.Array(
    Schema.Struct({ username: Schema.String, before: SyncedRank }),
  ),
  rankChanges: Schema.Array(
    Schema.Struct({
      username: Schema.String,
      before: SyncedRank,
      after: SyncedRank,
    }),
  ),
});
export type ClanSyncChanges = typeof ClanSyncChanges.Type;

const clanSync = {
  id: Schema.Int,
  /** Whose plugin sent it. Null when they have no profile anymore. */
  by: Schema.NullOr(Schema.String),
  takenAt: Schema.String,
  ...ClanSyncChanges.fields,
};

/** The lists of the game that staff sent of their clan. */
export const ClanSyncs = Schema.Struct({
  /** One where we still look up if who is missing has another name now. */
  checking: Schema.NullOr(
    Schema.Struct({
      by: Schema.NullOr(Schema.String),
      takenAt: Schema.String,
    }),
  ),
  /** What one would change when someone says yes to it. */
  waiting: Schema.NullOr(
    Schema.Struct({
      ...clanSync,
      /** Who stays, as they probably have another name now. */
      renamed: Schema.Array(Schema.String),
      /** Who got another name in the last days, and stays too. */
      newNames: Schema.Array(
        Schema.Struct({ before: Schema.String, now: Schema.String }),
      ),
      /** How many are on it, and how many of those have no profile. */
      listed: Schema.Int,
      notOnRuneProfile: Schema.Int,
    }),
  ),
  /** The last ones, latest first. */
  history: Schema.Array(
    Schema.Struct({
      ...clanSync,
      status: Schema.Literals(["applied", "dismissed", "undone"]),
      undoneAt: Schema.NullOr(Schema.String),
    }),
  ),
});
export interface ClanSyncs extends Schema.Schema.Type<typeof ClanSyncs> {}

/** Ours come out at 20 to 300 KB, so this is only a guard against abuse. */
const MAX_IMAGE_SIZE = ByteSize.mebibytes(1);
/** Both images, and some room for the links and the form around them. */
const MAX_FORM_SIZE = ByteSize.kibibytes(2 * 1024 + 16);

/** A new one, or null for the empty field that takes it off. */
const Image = Schema.Union([
  Schema.Struct({
    bytes: Schema.Uint8Array.check(
      Schema.makeFilter(
        ({ byteLength }) =>
          byteLength <= Number(MAX_IMAGE_SIZE) || "Invalid file size",
      ),
    ),
  }),
  Schema.Literal("").pipe(
    Schema.decodeTo(Schema.Null, {
      decode: SchemaGetter.transform(() => null),
      encode: SchemaGetter.transform(() => "" as const),
    }),
  ),
]);

/**
 * Every tab shares the login. So a tab says which profile it shows, or it could
 * change another one.
 */
const shownProfile = { username: Schema.String };

export const ClanPageForm = Schema.Struct({
  ...shownProfile,
  links: Schema.fromJsonString(TypedClanLinks),
  /** Left out to keep the one there is. */
  logo: Schema.optionalKey(Image),
  banner: Schema.optionalKey(Image),
  /** Away from the other profile, when the Patreon covers the page of that. */
  move: Schema.optionalKey(Schema.Literal("true")),
});

const noProfile = [withCode(NotLoggedIn), withCode(AccountNotFound)] as const;
const otherProfile = [...noProfile, withCode(OtherProfile)] as const;

/** Which list they looked at, so nothing happens when there is another one. */
const decisionOnSync = {
  payload: Schema.Struct({
    ...shownProfile,
    id: Schema.Int.check(Schema.isInt32()),
  }),
  success: ClanSyncs,
  error: [...otherProfile, withCode(NotClanStaff), withCode(ClanSyncGone)],
} as const;

/**
 * How someone's own profile and clan look. The plugin knows the id of a player,
 * which proves that it's theirs, and gets a link for it that works once. The
 * website never sees that id: it gets a session for this one profile. There is a
 * limit on what logs someone in, or asks something of Patreon or Cloudflare.
 */
export class CustomizeGroup extends HttpApiGroup.make("customize").add(
  HttpApiEndpoint.post("link", "/customize/link", {
    payload: Schema.Struct({
      id: AccountIdParam,
      /** The look of a clan has its own button in the plugin. */
      page: Schema.Literals(["profile", "clan"]).pipe(
        Schema.withDecodingDefaultTypeKey(Effect.succeed("profile" as const)),
      ),
    }),
    success: Schema.Struct({ url: Schema.String }),
    error: [withCode(AccountNotFound), withCode(Banned)],
  }).annotate(RateLimitPolicy, "customize"),
  HttpApiEndpoint.post("logIn", "/customize/session", {
    payload: Schema.Struct({
      token: Schema.String.check(Schema.isBetweenLength(64, 64)),
    }),
    success: Customization,
    error: [withCode(LoginLinkExpired), withCode(AccountNotFound)],
  }).annotate(RateLimitPolicy, "customize"),
  /** Null for who isn't logged in. */
  HttpApiEndpoint.get("get", "/customize/session", {
    success: Schema.NullOr(Customization),
  }),
  HttpApiEndpoint.post("logOut", "/customize/logout"),
  HttpApiEndpoint.post("saveLook", "/customize/look", {
    payload: Schema.Struct({ ...shownProfile, look: Cosmetics }),
    success: Customization,
    error: [...otherProfile, withCode(SupportRequired)],
  }).annotate(RateLimitPolicy, "customize"),

  /** Gives the page of Patreon to go to. */
  HttpApiEndpoint.post("startPatreon", "/customize/patreon/start", {
    payload: Schema.Struct(shownProfile),
    success: Schema.Struct({ url: Schema.String }),
    error: [...otherProfile, withCode(PatreonError)],
  }).annotate(RateLimitPolicy, "customize"),
  /** With what they come back with. */
  HttpApiEndpoint.post("finishPatreon", "/customize/patreon/finish", {
    payload: Schema.Struct({
      code: Schema.String.check(Schema.isBetweenLength(1, 500)),
      state: Schema.String,
    }),
    success: ConnectPatreonResult,
    error: [
      ...noProfile,
      withCode(PatreonStateMismatch),
      withCode(PatreonError),
    ],
  }).annotate(RateLimitPolicy, "customize"),
  HttpApiEndpoint.post("replacePatreon", "/customize/patreon/replace", {
    payload: Schema.Struct({
      ...shownProfile,
      /** The name of the profile that makes room. */
      replace: Schema.String,
    }),
    success: ConnectPatreonResult,
    error: [
      ...otherProfile,
      withCode(PatreonStateMismatch),
      withCode(PatreonError),
    ],
  }).annotate(RateLimitPolicy, "customize"),
  HttpApiEndpoint.post("disconnectPatreon", "/customize/patreon/disconnect", {
    payload: Schema.Struct(shownProfile),
    success: Customization,
    error: otherProfile,
  }).annotate(RateLimitPolicy, "customize"),

  HttpApiEndpoint.get("getClan", "/customize/clan", {
    success: ClanCustomization,
    error: noProfile,
  }),
  HttpApiEndpoint.post("saveClan", "/customize/clan", {
    payload: ClanPageForm.pipe(HttpApiSchema.asMultipartStream()),
    success: ClanCustomization,
    error: [
      ...otherProfile,
      withCode(ClanSupportRequired),
      withCode(NotClanEditor),
      withCode(ClanPageBlocked),
      withCode(ClanPageElsewhere),
      withCode(InvalidImage),
    ],
  })
    .annotate(RateLimitPolicy, "customize")
    .annotate(HttpIncomingMessage.MaxBodySize, MAX_FORM_SIZE)
    .annotate(TimeLimit, UPLOAD_TIME_LIMIT),

  HttpApiEndpoint.post("claimClan", "/customize/clan/claim", {
    payload: Schema.Struct(shownProfile),
    success: ClanCustomization,
    error: [...otherProfile, withCode(NotClanOwner), withCode(ClanBlocked)],
  }).annotate(RateLimitPolicy, "customize"),
  HttpApiEndpoint.post("setClanStaff", "/customize/clan/staff", {
    payload: Schema.Struct({
      ...shownProfile,
      /** The name of who becomes staff, or stops being it. */
      member: Schema.String.check(Schema.isBetweenLength(1, 20), isStorable),
      isStaff: Schema.Boolean,
    }),
    success: ClanCustomization,
    error: [
      ...otherProfile,
      withCode(NotClanOwner),
      withCode(NotClanMember),
      withCode(ClanStaffFull),
    ],
  }).annotate(RateLimitPolicy, "customize"),

  HttpApiEndpoint.get("getClanSyncs", "/customize/clan/syncs", {
    success: ClanSyncs,
    error: [...noProfile, withCode(NotClanStaff)],
  }),
  HttpApiEndpoint.post(
    "confirmClanSync",
    "/customize/clan/syncs/confirm",
    decisionOnSync,
  ).annotate(RateLimitPolicy, "customize"),
  HttpApiEndpoint.post(
    "dismissClanSync",
    "/customize/clan/syncs/dismiss",
    decisionOnSync,
  ).annotate(RateLimitPolicy, "customize"),
  HttpApiEndpoint.post(
    "undoClanSync",
    "/customize/clan/syncs/undo",
    decisionOnSync,
  ).annotate(RateLimitPolicy, "customize"),
) {}
