import { Schema } from "effect";

const maybe = <S extends Schema.Top>(schema: S) =>
  Schema.optional(Schema.NullOr(schema));

const Reference = Schema.Struct({ id: Schema.String });

const Member = Schema.Struct({
  attributes: maybe(
    Schema.Struct({
      full_name: maybe(Schema.String),
      pledge_relationship_start: maybe(Schema.String),
    }),
  ),
  relationships: Schema.Struct({
    currently_entitled_tiers: Schema.Struct({ data: Schema.Array(Reference) }),
    // Null when they deleted their Patreon account.
    user: Schema.optional(Schema.Struct({ data: maybe(Reference) })),
  }),
});
interface Member extends Schema.Schema.Type<typeof Member> {}

export const Identity = Schema.Struct({
  data: Schema.Struct({
    ...Reference.fields,
    relationships: maybe(
      Schema.Struct({
        memberships: maybe(Schema.Struct({ data: Schema.Array(Reference) })),
      }),
    ),
  }),
  included: Schema.optional(
    Schema.Array(
      Schema.Union([
        Schema.Struct({ type: Schema.Literal("member"), ...Member.fields }),
        // Or one that we can't read.
        Schema.Struct({ type: Schema.String }),
      ]),
    ),
  ),
});

export const Campaign = Schema.Struct({
  data: Schema.Struct({
    relationships: Schema.Struct({
      tiers: Schema.Struct({ data: Schema.Array(Reference) }),
    }),
  }),
});

export const Members = Schema.Struct({
  data: Schema.Array(Schema.Struct({ ...Reference.fields, ...Member.fields })),
  meta: Schema.Struct({
    pagination: Schema.Struct({
      cursors: maybe(Schema.Struct({ next: maybe(Schema.String) })),
      /** Of all pages. Without it, we can't know if someone was left out. */
      total: Schema.Finite,
    }),
  }),
});

export const EventBody = Schema.fromJsonString(Schema.Struct({ data: Member }));

export const tierIdsOf = (member: Member) =>
  member.relationships.currently_entitled_tiers.data.map(({ id }) => id);
