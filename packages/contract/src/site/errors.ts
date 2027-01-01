import { Effect, Schema, pipe } from "effect";

import { MAX_CLAN_STAFF } from "@runeprofile/domain/clan";
import { MAX_OPEN } from "@runeprofile/domain/competitions";

const message = (text: string) =>
  Schema.String.pipe(Schema.withConstructorDefault(Effect.succeed(text)));

export class InvalidCursor extends Schema.TaggedError<InvalidCursor>()(
  "InvalidCursor",
  { message: message("Invalid cursor.") },
  { httpApiStatus: 400 },
) {}

export class FileNotFound extends Schema.TaggedError<FileNotFound>()(
  "FileNotFound",
  { message: message("File not found.") },
  { httpApiStatus: 404 },
) {}

export class AccountNotFound extends Schema.TaggedError<AccountNotFound>()(
  "AccountNotFound",
  { message: message("Account not found.") },
  { httpApiStatus: 404 },
) {}

export class ClanNotFound extends Schema.TaggedError<ClanNotFound>()(
  "ClanNotFound",
  { message: message("Nobody in this clan has a profile yet.") },
  { httpApiStatus: 404 },
) {}

export class ActivityNotFound extends Schema.TaggedError<ActivityNotFound>()(
  "ActivityNotFound",
  { message: message("Activity not found.") },
  { httpApiStatus: 404 },
) {}

export class CollectionLogPageNotFound extends Schema.TaggedError<CollectionLogPageNotFound>()(
  "CollectionLogPageNotFound",
  { message: message("The given page does not exist.") },
  { httpApiStatus: 404 },
) {}

export class Banned extends Schema.TaggedError<Banned>()(
  "Banned",
  {
    message: message(
      "This account is banned from RuneProfile. Think it's a mistake? Ask in our Discord.",
    ),
  },
  { httpApiStatus: 403 },
) {}

export class NotRealGame extends Schema.TaggedError<NotRealGame>()(
  "NotRealGame",
  {
    message: message(
      "This looks like an account from a private server or a special world, which RuneProfile doesn't support. Think it's a mistake? Ask in our Discord.",
    ),
  },
  { httpApiStatus: 403 },
) {}

export class Unverified extends Schema.TaggedError<Unverified>()(
  "Unverified",
  {
    message: message(
      "We couldn't check this account with the hiscores. Please try again later.",
    ),
  },
  { httpApiStatus: 500 },
) {}

export class FailedToUploadFile extends Schema.TaggedError<FailedToUploadFile>()(
  "FailedToUploadFile",
  { message: message("Failed to upload file.") },
  { httpApiStatus: 500 },
) {}

export class RequestTooLarge extends Schema.TaggedError<RequestTooLarge>()(
  "RequestTooLarge",
  { message: message("This request is too large.") },
  { httpApiStatus: 413 },
) {}

export class HiscoresError extends Schema.TaggedError<HiscoresError>()(
  "HiscoresError",
  { message: message("Failed to fetch hiscores.") },
  { httpApiStatus: 500 },
) {}

export class RateLimitExceeded extends Schema.TaggedError<RateLimitExceeded>()(
  "RateLimitExceeded",
  { message: message("Too many requests") },
  { httpApiStatus: 429 },
) {}

export class LoginLinkExpired extends Schema.TaggedError<LoginLinkExpired>()(
  "LoginLinkExpired",
  { message: message("This link has expired or was already used.") },
  { httpApiStatus: 401 },
) {}

export class NotLoggedIn extends Schema.TaggedError<NotLoggedIn>()(
  "NotLoggedIn",
  {
    message: message("Open this page from the RuneProfile plugin to log in."),
  },
  { httpApiStatus: 401 },
) {}

export class OtherProfile extends Schema.TaggedError<OtherProfile>()(
  "OtherProfile",
  {
    message: message(
      "You logged in to another profile in the meantime. Reload the page first.",
    ),
  },
  { httpApiStatus: 409 },
) {}

export class SupportRequired extends Schema.TaggedError<SupportRequired>()(
  "SupportRequired",
  { message: message("Only supporters can save a look.") },
  { httpApiStatus: 403 },
) {}

export class PatreonError extends Schema.TaggedError<PatreonError>()(
  "PatreonError",
  { message: message("Could not reach Patreon. Please try again.") },
  { httpApiStatus: 500 },
) {}

export class PatreonStateMismatch extends Schema.TaggedError<PatreonStateMismatch>()(
  "PatreonStateMismatch",
  {
    message: message(
      "Connecting to Patreon was interrupted. Please try again.",
    ),
  },
  { httpApiStatus: 400 },
) {}

export class ClanSupportRequired extends Schema.TaggedError<ClanSupportRequired>()(
  "ClanSupportRequired",
  { message: message("Only clan supporters can change their clan's page.") },
  { httpApiStatus: 403 },
) {}

export class NotClanEditor extends Schema.TaggedError<NotClanEditor>()(
  "NotClanEditor",
  {
    message: message(
      "Only the owner who claimed a clan and their staff can change its page.",
    ),
  },
  { httpApiStatus: 403 },
) {}

export class NotClanOwner extends Schema.TaggedError<NotClanOwner>()(
  "NotClanOwner",
  { message: message("Only the owner of a clan can do this.") },
  { httpApiStatus: 403 },
) {}

export class ClanBlocked extends Schema.TaggedError<ClanBlocked>()(
  "ClanBlocked",
  { message: message("This clan can't be managed right now.") },
  { httpApiStatus: 403 },
) {}

export class NotClanMember extends Schema.TaggedError<NotClanMember>()(
  "NotClanMember",
  { message: message("This player isn't in your clan on RuneProfile.") },
  { httpApiStatus: 404 },
) {}

export class ClanStaffFull extends Schema.TaggedError<ClanStaffFull>()(
  "ClanStaffFull",
  { message: message(`A clan can have up to ${MAX_CLAN_STAFF} staff.`) },
  { httpApiStatus: 409 },
) {}

export class NotClanStaff extends Schema.TaggedError<NotClanStaff>()(
  "NotClanStaff",
  { message: message("Only the owner of a clan and their staff can do this.") },
  { httpApiStatus: 403 },
) {}

export class InvalidRoster extends Schema.TaggedError<InvalidRoster>()(
  "InvalidRoster",
  { message: message("This list of members can't be used.") },
  { httpApiStatus: 400 },
) {}

export class ClanSyncGone extends Schema.TaggedError<ClanSyncGone>()(
  "ClanSyncGone",
  {
    message: message(
      "This changed since you looked. Nothing was done. Look at it again first.",
    ),
  },
  { httpApiStatus: 409 },
) {}

export class ClanPageBlocked extends Schema.TaggedError<ClanPageBlocked>()(
  "ClanPageBlocked",
  { message: message("This clan's page can't be changed right now.") },
  { httpApiStatus: 403 },
) {}

export class ClanPageElsewhere extends Schema.TaggedError<ClanPageElsewhere>()(
  "ClanPageElsewhere",
  { message: message("Your Patreon already covers another clan's page.") },
  { httpApiStatus: 409 },
) {}

export class InvalidImage extends Schema.TaggedError<InvalidImage>()(
  "InvalidImage",
  { message: message("This picture can't be used. Please try another one.") },
  { httpApiStatus: 400 },
) {}

export class CompetitionNotFound extends Schema.TaggedError<CompetitionNotFound>()(
  "CompetitionNotFound",
  { message: message("This competition doesn't exist.") },
  { httpApiStatus: 404 },
) {}

export class InvalidCompetition extends Schema.TaggedError<InvalidCompetition>()(
  "InvalidCompetition",
  { message: Schema.String },
  { httpApiStatus: 400 },
) {}

export class CompetitionStarted extends Schema.TaggedError<CompetitionStarted>()(
  "CompetitionStarted",
  {
    message: message(
      "This competition has started, so only its title and end can change.",
    ),
  },
  { httpApiStatus: 409 },
) {}

export class CompetitionOver extends Schema.TaggedError<CompetitionOver>()(
  "CompetitionOver",
  { message: message("This competition is over, so it can't change.") },
  { httpApiStatus: 409 },
) {}

export class CompetitionsPaused extends Schema.TaggedError<CompetitionsPaused>()(
  "CompetitionsPaused",
  {
    message: message(
      "We can't check the hiscores right now, so no competition can start. Please try again later.",
    ),
  },
  { httpApiStatus: 409 },
) {}

export class TooManyCompetitions extends Schema.TaggedError<TooManyCompetitions>()(
  "TooManyCompetitions",
  {
    message: message(
      `A clan can have ${MAX_OPEN} competitions at once, with the planned ones.`,
    ),
  },
  { httpApiStatus: 409 },
) {}

export class NotInCompetition extends Schema.TaggedError<NotInCompetition>()(
  "NotInCompetition",
  { message: message("This player isn't in the competition.") },
  { httpApiStatus: 404 },
) {}

/** The website and the plugin read the kind of an error from `code`. */
export const withCode = <
  Failure extends Schema.Constraint & {
    readonly fields: { readonly _tag: Schema.Constraint };
  },
>(
  failure: Failure,
) => pipe(failure, Schema.encodeKeys({ _tag: "code" }));
