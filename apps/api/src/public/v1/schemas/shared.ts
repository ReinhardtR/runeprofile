import { z } from "@hono/zod-openapi";

import {
  ActivityEventTypeSchema,
  type ActivityEventTypeValue,
} from "@runeprofile/runescape";

const MAX_ACTIVITIES_LIMIT = 50;
const DEFAULT_ACTIVITIES_LIMIT = 20;

export const ErrorSchema = z
  .object({
    error: z.string(),
    code: z.string(),
  })
  .openapi("Error");

export const UsernameParam = z
  .string()
  .min(1)
  .max(12)
  .openapi({
    param: { name: "username", in: "path" },
    example: "pgn",
    description: "The player's RuneScape username",
  });

export const ClanNameParam = z
  .string()
  .min(1)
  .max(100)
  .openapi({
    param: { name: "name", in: "path" },
    example: "The Pax",
    description: "The clan name",
  });

export const GroupNameParam = z
  .string()
  .min(1)
  .max(100)
  .openapi({
    param: { name: "name", in: "path" },
    description: "The Group Ironman group name",
  });

export const ActivitiesLimitQuery = z.coerce
  .number()
  .int()
  .min(1)
  .max(MAX_ACTIVITIES_LIMIT)
  .optional()
  .default(DEFAULT_ACTIVITIES_LIMIT)
  .openapi({
    param: { name: "limit", in: "query" },
    description: `Number of activities per page (max ${MAX_ACTIVITIES_LIMIT})`,
  });

export const ActivityTypesQuery = z
  .string()
  .optional()
  .transform((val) => {
    if (!val) return undefined;
    const types = val
      .split(",")
      .filter(
        (t): t is ActivityEventTypeValue =>
          ActivityEventTypeSchema.safeParse(t).success,
      );
    return types.length > 0 ? types : undefined;
  })
  .openapi({
    param: {
      name: "activityTypes",
      in: "query",
      style: "form",
      explode: false,
    },
    description: "Comma-separated list of activity types to filter by.",
    type: "array",
    items: {
      type: "string",
      enum: ActivityEventTypeSchema.options,
    },
  });

export const CursorQuery = z
  .string()
  .optional()
  .openapi({
    param: { name: "cursor", in: "query" },
    description: "Opaque cursor for pagination. Omit for first page.",
  });

export const DirectionQuery = z
  .enum(["next", "prev"])
  .optional()
  .default("next")
  .openapi({
    param: { name: "direction", in: "query" },
    description: "Pagination direction relative to cursor",
  });

export const FromQuery = z.coerce
  .date()
  .optional()
  .openapi({
    param: { name: "from", in: "query" },
    type: "string",
    format: "date-time",
    example: "2026-06-01T00:00:00Z",
    description:
      "Only include activities at or after this time (inclusive). ISO 8601.",
  });

export const ToQuery = z.coerce
  .date()
  .optional()
  .openapi({
    param: { name: "to", in: "query" },
    type: "string",
    format: "date-time",
    example: "2026-06-19T00:00:00Z",
    description:
      "Only include activities at or before this time (inclusive). ISO 8601.",
  });

export const AccountTypeSchema = z
  .object({
    id: z.number(),
    key: z.string(),
    name: z.string(),
  })
  .openapi("AccountType");

// --- Shared error responses ---

const errorContent = {
  "application/json": { schema: ErrorSchema },
};

export const BadRequestResponse = {
  content: errorContent,
  description: "Validation error (invalid parameters or query)",
} as const;

export const NotFoundResponse = {
  content: errorContent,
  description: "Resource not found",
} as const;

export const AccountNotFoundResponse = {
  content: errorContent,
  description: "Account not found",
} as const;

export const RateLimitResponse = {
  content: errorContent,
  description: "Rate limit exceeded",
} as const;

export const InternalErrorResponse = {
  content: errorContent,
  description: "Internal server error",
} as const;
