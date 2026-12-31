import { Predicate, Record, Schema } from "effect";
import { OpenApi } from "effect/http-api";

import { ActivityType } from "@runeprofile/domain/activity";

export const Timestamp = Schema.String.annotate({ format: "date-time" });

/**
 * A query holds only text, so that is what Effect documents. These say what the
 * text has to be.
 */
export const parameters = (docs: Record<string, object>) =>
  OpenApi.annotations({
    transform: (operation) => ({
      ...operation,
      parameters: operation["parameters"].map(
        (parameter: { readonly name: string }) => ({
          ...parameter,
          ...docs[parameter.name],
        }),
      ),
    }),
  });

export const page = (limit: {
  readonly of: string;
  readonly max: number;
  readonly default: number;
}) => ({
  cursor: {
    schema: {
      type: "string",
      description: "Opaque cursor for pagination. Omit for first page.",
    },
  },
  direction: {
    schema: {
      type: "string",
      enum: ["next", "prev"],
      default: "next",
      description: "Pagination direction relative to cursor",
    },
  },
  limit: {
    schema: {
      type: "integer",
      minimum: 1,
      maximum: limit.max,
      default: limit.default,
      description: `Number of ${limit.of} per page (max ${limit.max})`,
    },
  },
});

const time = (which: string, example: string) => ({
  schema: {
    type: "string",
    format: "date-time",
    examples: [example],
    description: `Only include activities at or ${which} this time (inclusive). ISO 8601.`,
  },
});

export const activityFilters = {
  activityTypes: {
    style: "form",
    explode: false,
    schema: {
      type: "array",
      items: { type: "string", enum: ActivityType.literals },
      description: "Comma-separated list of activity types to filter by.",
    },
  },
  from: time("after", "2026-06-01T00:00:00Z"),
  to: time("before", "2026-06-19T00:00:00Z"),
};

/** We may add fields at any time, so the docs shouldn't rule them out. */
const allowMoreFields = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(allowMoreFields);
  if (!Predicate.isReadonlyObject(value)) return value;
  return Record.map(
    Record.filter(
      value,
      (field, key) => key !== "additionalProperties" || field !== false,
    ),
    allowMoreFields,
  );
};

type Route = Record<string, unknown>;

export const publicDocs = OpenApi.annotations({
  servers: [{ url: "https://api.runeprofile.com", description: "Production" }],
  override: { security: [{}, { apiKey: [] }] },
  transform: ({ info, paths, ...spec }) => ({
    ...Record.map(spec, allowMoreFields),
    paths: Record.map(paths, (routes: Record<string, Route>) =>
      Record.map(routes, (route) =>
        // Effect makes each route ask for a key, which goes before `override`.
        allowMoreFields(Record.remove(route, "security")),
      ),
    ),
    info: {
      ...info,
      contact: { name: "RuneProfile", url: "https://runeprofile.com" },
    },
  }),
});
