import { MAX_CLAN_STAFF } from "@runeprofile/runescape";

import { STATUS } from "~/lib/status";

export class RuneProfileError extends Error {
  status: (typeof STATUS)[keyof typeof STATUS];
  code: string;

  constructor(
    status: (typeof STATUS)[keyof typeof STATUS],
    code: string,
    message: string,
  ) {
    super(message);
    this.name = "RuneProfileError";
    this.status = status;
    this.code = code;
  }
}

export const RuneProfileRequestTooLargeError = new RuneProfileError(
  STATUS.PAYLOAD_TOO_LARGE,
  "RequestTooLarge",
  "This request is too large.",
);

export const RuneProfileAccountNotFoundError = new RuneProfileError(
  STATUS.NOT_FOUND,
  "AccountNotFound",
  "Account not found.",
);

export const RuneProfileActivityNotFoundError = new RuneProfileError(
  STATUS.NOT_FOUND,
  "ActivityNotFound",
  "Activity not found.",
);

export const RuneProfileInvalidCursorError = new RuneProfileError(
  STATUS.BAD_REQUEST,
  "InvalidCursor",
  "Invalid cursor.",
);

export const RuneProfileFailedToUploadFileError = new RuneProfileError(
  STATUS.INTERNAL_SERVER_ERROR,
  "FailedToUploadFile",
  "Failed to upload file.",
);

export const RuneProfileFailedToDeleteFileError = new RuneProfileError(
  STATUS.INTERNAL_SERVER_ERROR,
  "FailedToDeleteFile",
  "Failed to delete file.",
);

export const RuneProfileFileNotFoundError = new RuneProfileError(
  STATUS.NOT_FOUND,
  "FileNotFound",
  "File not found.",
);

export const RuneProfileHiscoresError = new RuneProfileError(
  STATUS.INTERNAL_SERVER_ERROR,
  "HiscoresError",
  "Failed to fetch hiscores.",
);

export const RuneProfileLoginLinkExpiredError = new RuneProfileError(
  STATUS.UNAUTHORIZED,
  "LoginLinkExpired",
  "This link has expired or was already used.",
);

export const RuneProfileNotLoggedInError = new RuneProfileError(
  STATUS.UNAUTHORIZED,
  "NotLoggedIn",
  "Open this page from the RuneProfile plugin to log in.",
);

export const RuneProfileOtherProfileError = new RuneProfileError(
  STATUS.CONFLICT,
  "OtherProfile",
  "You logged in to another profile in the meantime. Reload the page first.",
);

export const RuneProfileSupportRequiredError = new RuneProfileError(
  STATUS.FORBIDDEN,
  "SupportRequired",
  "Only supporters can save a look.",
);

export const RuneProfileClanSupportRequiredError = new RuneProfileError(
  STATUS.FORBIDDEN,
  "ClanSupportRequired",
  "Only clan supporters can change their clan's page.",
);

export const RuneProfileClanPageElsewhereError = new RuneProfileError(
  STATUS.CONFLICT,
  "ClanPageElsewhere",
  "Your Patreon already covers another clan's page.",
);

export const RuneProfileNotClanEditorError = new RuneProfileError(
  STATUS.FORBIDDEN,
  "NotClanEditor",
  "Only the owner of a clan and its staff can change its page.",
);

export const RuneProfileNotClanOwnerError = new RuneProfileError(
  STATUS.FORBIDDEN,
  "NotClanOwner",
  "Only the owner of a clan can do this.",
);

export const RuneProfileClanBlockedError = new RuneProfileError(
  STATUS.FORBIDDEN,
  "ClanBlocked",
  "This clan can't be managed right now.",
);

export const RuneProfileNotClanMemberError = new RuneProfileError(
  STATUS.NOT_FOUND,
  "NotClanMember",
  "This player isn't in your clan on RuneProfile.",
);

export const RuneProfileClanStaffFullError = new RuneProfileError(
  STATUS.CONFLICT,
  "ClanStaffFull",
  `A clan can have up to ${MAX_CLAN_STAFF} staff.`,
);

export const RuneProfileClanPageBlockedError = new RuneProfileError(
  STATUS.FORBIDDEN,
  "ClanPageBlocked",
  "This clan's page can't be changed right now.",
);

export const RuneProfileInvalidImageError = new RuneProfileError(
  STATUS.BAD_REQUEST,
  "InvalidImage",
  "This picture can't be used. Please try another one.",
);

export const RuneProfilePatreonError = new RuneProfileError(
  STATUS.INTERNAL_SERVER_ERROR,
  "PatreonError",
  "Could not reach Patreon. Please try again.",
);

export const RuneProfilePatreonStateError = new RuneProfileError(
  STATUS.BAD_REQUEST,
  "PatreonStateMismatch",
  "Connecting to Patreon was interrupted. Please try again.",
);

export const RuneProfileClogPageNotFoundError = new RuneProfileError(
  STATUS.NOT_FOUND,
  "CollectionLogPageNotFound",
  "The given page does not exist.",
);
