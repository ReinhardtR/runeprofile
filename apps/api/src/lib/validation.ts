import { zValidator as zv } from "@hono/zod-validator";
import { ValidationTargets } from "hono/types";
import { ZodError, ZodSchema, z } from "zod";

import {
  AccountTypes,
  ActivityEventTypeSchema,
  COLLECTION_LOG_TABS,
} from "@runeprofile/runescape";

// What the plugin makes of account number 0 (SHA-1, base64). Private servers give
// every player that number, so they would all share one profile, which then takes
// the name of whoever synced last.
export const ACCOUNT_ZERO_ID = "tlifxqsNyCzxIJnRwtQKuZToQQw=";

export const accountIdSchema = z
  .string()
  .trim()
  .length(28)
  .refine((id) => id !== ACCOUNT_ZERO_ID, "Private servers are not supported");

// Some clients report the local player's name with chat markup, e.g. an
// account icon: "<img=22>Name". RSNs can't contain "<" or ">", so strip tags.
export const usernameSchema = z
  .string()
  .transform((value) => value.replace(/<[^>]*>/g, ""))
  .pipe(z.string().trim().min(1).max(12));
export const clanNameSchema = z.string().trim().min(1).max(12);

export const accountTypeSchema = z.string().transform((val, ctx) => {
  const accountTypeId = Object.values(AccountTypes).find(
    (t) => t.key === val,
  )?.id;

  if (accountTypeId === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Invalid account type key",
    });
    return z.NEVER;
  }

  return accountTypeId;
});

export const collectionLogPageSchema = z.string().transform((val, ctx) => {
  const pageId = COLLECTION_LOG_TABS.flatMap((tab) =>
    tab.pages.map((p) => p.name.toLowerCase()),
  ).find((p) => p === val.toLowerCase());

  if (pageId === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Invalid collection log page",
    });
    return z.NEVER;
  }

  return pageId;
});

// Bounded because the page feeds an OFFSET and getGroupActivities' inner LIMIT.
export const paginationPageSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(1000)
  .optional()
  .catch(undefined);

export const cursorSchema = z.string().optional();

export const directionSchema = z
  .enum(["next", "prev"])
  .optional()
  .default("next");

export const limitSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(100)
  .optional()
  .default(10);

export const activityTypesSchema = z
  .string()
  .optional()
  .transform((val) => {
    if (!val) return undefined;
    const types = val
      .split(",")
      .filter(
        (t): t is z.infer<typeof ActivityEventTypeSchema> =>
          ActivityEventTypeSchema.safeParse(t).success,
      );
    return types.length > 0 ? types : undefined;
  });

function valueAtPath(data: unknown, path: (string | number)[]): unknown {
  let value = data;
  for (const key of path) {
    if (value === null || typeof value !== "object") return undefined;
    value = (value as Record<string | number, unknown>)[key];
  }
  return value;
}

// Short strings only: enough to see what a client actually sent for a field
// like username (hidden characters, markup) without logging bulk data.
const MAX_LOGGED_STRING_LENGTH = 64;

// Account ids must never be exposed, logs included. The rest are credentials.
const UNLOGGED_FIELDS = new Set(["id", "accountId", "token", "code", "state"]);

function describeRejectedValue(path: (string | number)[], data: unknown) {
  const field = path[path.length - 1];
  if (typeof field === "string" && UNLOGGED_FIELDS.has(field)) return {};
  const value = valueAtPath(data, path);
  if (typeof value !== "string") return { receivedType: typeof value };
  const truncated = value.slice(0, MAX_LOGGED_STRING_LENGTH);
  return {
    received: truncated,
    receivedLength: value.length,
    // Code points make invisible or look-alike characters visible in logs.
    receivedCodePoints: Array.from(truncated, (char) =>
      char.codePointAt(0)!.toString(16).padStart(4, "0"),
    ).join(" "),
  };
}

export const validator = <
  T extends ZodSchema,
  Target extends keyof ValidationTargets,
>(
  target: Target,
  schema: T,
) =>
  zv(target, schema, (result, c) => {
    if (!result.success) {
      // A bad list has an issue for every item, many times the size of the body.
      const issues = result.error.issues.slice(0, 10);
      // Log the issues, not the payload — a failed profile sync body can be
      // 100KB+ of collection log data.
      console.log({
        event: "validation_failed",
        target,
        issues: issues.map((issue) => ({
          path: issue.path.join("."),
          code: issue.code,
          message: issue.message,
          ...describeRejectedValue(issue.path, result.data),
        })),
      });
      return c.json(new ZodError(issues), 400);
    }
  });
