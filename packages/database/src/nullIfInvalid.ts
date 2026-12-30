import { Console, Effect, Option, Schema, SchemaIssue } from "effect";

const format = SchemaIssue.makeFormatterStandardSchemaV1();

/** For JSON in a list of rows, so a strange one can't fail all the others. */
export const nullIfInvalid = <S extends Schema.Top>(schema: S) =>
  Schema.NullOr(schema).pipe(
    Schema.catchDecoding((issue) =>
      Effect.as(
        Console.error("Skipped data we don't know:", format(issue).issues),
        Option.some(null),
      ),
    ),
  );
