import { Predicate, Record, Schema, Struct } from "effect";
import { OpenApi } from "effect/http-api";

import { ActivityType } from "@runeprofile/domain/activity";

export const Timestamp = Schema.String.annotate({ format: "date-time" });

/** What the docs of a route can't get from its schemas. */
export const details = ({
  parameters = {},
  answer,
}: {
  /** A query holds only text. These say what the text has to be. */
  readonly parameters?: Record<string, object>;
  /** What it answers, where a description can't be on the schema. */
  readonly answer?: string;
}) =>
  OpenApi.annotations({
    transform: ({ responses, ...operation }) => ({
      ...operation,
      parameters: operation["parameters"].map(
        (parameter: { readonly name: string }) => ({
          ...parameter,
          ...parameters[parameter.name],
        }),
      ),
      responses:
        answer === undefined
          ? responses
          : { ...responses, 200: { ...responses[200], description: answer } },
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

type Fields = { readonly [key: string]: unknown };

const fieldsOf = (value: unknown): Fields =>
  Predicate.isReadonlyObject(value) ? value : {};

/** Which `type` belongs to which shape, when all shapes have a name. */
const discriminatorOf = (variants: unknown, schemas: Fields) => {
  if (!Array.isArray(variants)) return {};
  const mapping = variants.flatMap((variant) => {
    const { $ref: ref } = fieldsOf(variant);
    if (typeof ref !== "string") return [];
    const { properties } = fieldsOf(schemas[ref.split("/").at(-1) ?? ""]);
    const { enum: types } = fieldsOf(fieldsOf(properties)["type"]);
    return Array.isArray(types) ? [[String(types[0]), ref] as const] : [];
  });
  return mapping.length === variants.length
    ? {
        discriminator: {
          propertyName: "type",
          mapping: Object.fromEntries(mapping),
        },
      }
    : {};
};

/**
 * What a schema can't say: we may add fields at any time, so the docs don't
 * rule them out, and generated code tells the kinds of activities apart by the
 * discriminator.
 */
const forGenerators = (value: unknown, schemas: Fields): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) => forGenerators(item, schemas));
  }
  if (!Predicate.isReadonlyObject(value)) return value;
  const { oneOf } = fieldsOf(value);
  return {
    ...Record.map(
      Record.filter(
        value,
        (field, key) => key !== "additionalProperties" || field !== false,
      ),
      (field) => forGenerators(field, schemas),
    ),
    ...discriminatorOf(oneOf, schemas),
  };
};

type Routes = Record<string, Record<string, unknown>>;

/**
 * Generated code has names from the paths, and those have always been without
 * `/v1`. An `operationId` would change these names too.
 */
export const publicDocs = OpenApi.annotations({
  servers: [
    { url: "https://api.runeprofile.com/v1", description: "Production" },
  ],
  override: { security: [{}, { apiKey: [] }] },
  transform: ({ openapi, info, servers, security, components, paths }) => ({
    openapi,
    info: {
      ...info,
      contact: { name: "RuneProfile", url: "https://runeprofile.com" },
    },
    servers,
    security,
    components: forGenerators(components, components.schemas),
    paths: Record.mapEntries(paths, (routes: Routes, path) => [
      path.replace(/^\/v1/, ""),
      Record.map(routes, (route) =>
        forGenerators(
          // Effect makes each route ask for a key, which goes before `override`.
          Struct.omit(route, ["security", "operationId"]),
          components.schemas,
        ),
      ),
    ]),
  }),
});
