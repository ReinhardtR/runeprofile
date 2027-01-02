import { Schema, SchemaGetter, Struct } from "effect";

import { AccountId } from "@runeprofile/domain/account";
import { BanReason } from "@runeprofile/domain/bans";
import { ClaimEvidence } from "@runeprofile/domain/clan-claims";
import { HiscoresFit } from "@runeprofile/domain/hiscores";

/** What the API says when it doesn't know itself whether something was done. */
export const UNEXPECTED = "Something unexpected went wrong. The log says what.";

/** A couple of messages. */
export const MAX_RESENT_ACTIVITIES = 25;

export const ResendChannel = Schema.Struct({
  channelId: Schema.String,
  /** Whether the channel watches the player, their clan or both. */
  via: Schema.Array(Schema.Literals(["player", "clan"])),
  /** Null for a channel that the bot can't see anymore. */
  channelName: Schema.NullOr(Schema.String),
  guildName: Schema.NullOr(Schema.String),
});
export interface ResendChannel extends Schema.Schema.Type<
  typeof ResendChannel
> {}

export const Resend = Schema.Struct({
  accountId: AccountId,
  activityIds: Schema.Array(Schema.String),
  channelId: Schema.String,
  ignoreFilters: Schema.Boolean,
});
export interface Resend extends Schema.Schema.Type<typeof Resend> {}

export const ResendResult = Schema.Struct({
  channels: Schema.Array(
    Schema.Struct({
      channelId: Schema.String,
      /** After the filters of the channel. */
      activityCount: Schema.Finite,
      messagesSent: Schema.Finite,
      error: Schema.optionalKey(Schema.String),
    }),
  ),
  skipped: Schema.optionalKey(
    Schema.Literals(["no_activities", "no_watching_channels"]),
  ),
  /** Those of someone else, and those we can't read. */
  activitiesNotFound: Schema.Finite,
});
export interface ResendResult extends Schema.Schema.Type<typeof ResendResult> {}

export const NewBan = Schema.Struct({
  accountId: AccountId,
  reason: BanReason,
  note: Schema.NullOr(Schema.String),
  deletesProfile: Schema.Boolean,
  /** For someone we refused. When they have a profile now, nothing happens. */
  expectsNoProfile: Schema.optionalKey(Schema.Boolean),
});
export interface NewBan extends Schema.Schema.Type<typeof NewBan> {}

/** The game shows names with a no-break space, which looks the same. */
const Username = Schema.String.pipe(
  Schema.decodeTo(
    Schema.Trimmed.check(Schema.isMinLength(1), Schema.isMaxLength(20)),
    {
      decode: SchemaGetter.transform((name) => name.replace(/\s/g, " ")),
      encode: SchemaGetter.passthrough(),
    },
  ),
);

/** What can be changed by hand. */
export const EditableAccount = Schema.Struct({
  username: Username,
  clanName: Schema.NullOr(Schema.String),
  clanRank: Schema.NullOr(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 127 })),
  ),
  // The game has icons with a number below zero.
  clanIcon: Schema.NullOr(Schema.Finite.check(Schema.isInt32())),
  clanTitle: Schema.NullOr(Schema.String),
  groupName: Schema.NullOr(Schema.String),
});

/** What is left out stays as it is. */
export const AccountChanges = EditableAccount.mapFields(
  Struct.map(Schema.optionalKey),
);
export interface AccountChanges extends Schema.Schema.Type<
  typeof AccountChanges
> {}

export const AccountUpdate = Schema.Struct({
  accountId: AccountId,
  changes: AccountChanges,
});
export interface AccountUpdate extends Schema.Schema.Type<
  typeof AccountUpdate
> {}

/**
 * To give a name to who waits for it, with everything it was decided on. When
 * any of it changed since, nothing happens.
 */
export const NameGrant = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  pendingUsername: Schema.String,
  /** Who has the name. Null when nobody does. */
  holder: Schema.NullOr(
    Schema.Struct({ id: AccountId, updatedAt: Schema.String }),
  ),
});
export interface NameGrant extends Schema.Schema.Type<typeof NameGrant> {}

const NameOwner = Schema.Struct({
  totalLevel: Schema.Finite,
  /** Null when there is nothing to compare with. */
  fit: Schema.NullOr(HiscoresFit),
});

/** Whose XP the hiscores have for a name that someone waits for. */
export const NameCheck = Schema.Struct({
  hiscores: Schema.Literals(["known", "unknown", "unavailable"]),
  claimant: NameOwner,
  /** Who has the name with us. Null when nobody does. */
  holder: Schema.NullOr(NameOwner),
});
export interface NameCheck extends Schema.Schema.Type<typeof NameCheck> {}

/** Someone who has the owner's rank in this clan, as far as their game says. */
export const ClanCandidate = Schema.Struct({
  clanName: Schema.String,
  accountId: AccountId,
});
export interface ClanCandidate extends Schema.Schema.Type<
  typeof ClanCandidate
> {}

export const ClanOwnerCheck = Schema.Struct({
  ...ClaimEvidence.fields,
  /** Who the ones that disagree say it is, and how many do. */
  named: Schema.Array(
    Schema.Struct({ name: Schema.String, members: Schema.Int }),
  ),
  /** Null when we know nothing of this clan yet. */
  clanId: Schema.NullOr(Schema.Int),
  /** Their own clan, when this looks like the new name of it. */
  renamedFrom: Schema.NullOr(Schema.String),
  /**
   * Another clan has the name that theirs would get. That one would keep all that
   * it has, without a name.
   */
  isNameInUse: Schema.Boolean,
});
export interface ClanOwnerCheck extends Schema.Schema.Type<
  typeof ClanOwnerCheck
> {}

/**
 * To make someone the owner of a clan, with what it was decided on. When the
 * clan has another owner since, or less speaks for it, nothing happens.
 */
export const ClanGrant = Schema.Struct({
  ...ClanCandidate.fields,
  /** Null when the clan has no owner. */
  ownerId: Schema.NullOr(AccountId),
  evidence: ClanOwnerCheck,
});
export interface ClanGrant extends Schema.Schema.Type<typeof ClanGrant> {}

export const ClanClaimDenial = Schema.Struct({
  ...ClanCandidate.fields,
  /** When they claimed it. */
  createdAt: Schema.String,
});
export interface ClanClaimDenial extends Schema.Schema.Type<
  typeof ClanClaimDenial
> {}

/** To take a clan back from this owner. */
export const ClanTakeover = Schema.Struct({
  clanName: Schema.String,
  ownerId: AccountId,
});
export interface ClanTakeover extends Schema.Schema.Type<typeof ClanTakeover> {}

/** To give a clan the last name it had, when no other clan has that now. */
export const ClanNameReturn = Schema.Struct({
  clanId: Schema.Int,
  clanName: Schema.String,
});
export interface ClanNameReturn extends Schema.Schema.Type<
  typeof ClanNameReturn
> {}

export const ClanBlock = Schema.Struct({
  clanName: Schema.NonEmptyString,
  /** Null when nobody claimed it yet. */
  clanId: Schema.NullOr(Schema.Int),
  isBlocked: Schema.Boolean,
});
export interface ClanBlock extends Schema.Schema.Type<typeof ClanBlock> {}

/**
 * What the API does for the admin. It has no URL: only a worker of ours with a
 * binding to it can call it, and that one checks who asks. A call that fails
 * does so with a message to show.
 */
export interface AdminRpc {
  readonly listResendChannels: (
    accountId: string,
  ) => Promise<ReadonlyArray<ResendChannel>>;
  readonly resendActivities: (
    resend: typeof Resend.Encoded,
  ) => Promise<ResendResult>;
  readonly banAccount: (ban: typeof NewBan.Encoded) => Promise<void>;
  readonly updateAccount: (
    update: typeof AccountUpdate.Encoded,
  ) => Promise<void>;
  readonly deleteAccount: (accountId: string) => Promise<void>;
  readonly giveName: (grant: typeof NameGrant.Encoded) => Promise<void>;
  /** Asks the hiscores about the name that this player waits for. */
  readonly checkName: (accountId: string) => Promise<NameCheck>;
  /** What speaks for and against them owning the clan. */
  readonly checkClanOwner: (
    candidate: typeof ClanCandidate.Encoded,
  ) => Promise<ClanOwnerCheck>;
  readonly giveClan: (grant: typeof ClanGrant.Encoded) => Promise<void>;
  readonly denyClanClaim: (
    denial: typeof ClanClaimDenial.Encoded,
  ) => Promise<void>;
  /** They can't claim it again, and who they picked can't run it anymore. */
  readonly takeClanBack: (
    takeover: typeof ClanTakeover.Encoded,
  ) => Promise<void>;
  readonly giveClanNameBack: (
    request: typeof ClanNameReturn.Encoded,
  ) => Promise<void>;
  /** Nobody can run a blocked clan, and what they put on its page is hidden. */
  readonly setClanBlocked: (block: typeof ClanBlock.Encoded) => Promise<void>;
  /** A small PNG, of the default player for who has no model. */
  readonly drawFace: (username: string) => Promise<Uint8Array<ArrayBuffer>>;
}
