import { Record, Result, Schema, SchemaIssue } from "effect";

const messageOf = SchemaIssue.makeFormatterDefault();

/** Tries what was typed as text and as a number, and empty as "nothing". */
const readField = (field: Schema.Decoder<unknown>, text: string) => {
  const read = Schema.decodeUnknownResult(field);
  const reasonOf = ({ issue }: Schema.SchemaError) => messageOf(issue);
  if (text === "") return Result.mapError(read(null), () => "Fill this in.");
  const number = Number(text);
  return read(text).pipe(
    Result.orElse(() => read(Number.isNaN(number) ? text : number)),
    Result.mapError(reasonOf),
  );
};

/** Checks a form with the schemas the server uses. */
export const readFields = (
  fields: Readonly<Record<string, Schema.Decoder<unknown>>>,
  typed: Readonly<Record<string, string>>,
) => {
  const read = Record.map(fields, (field, name) =>
    readField(field, (typed[name] ?? "").trim()),
  );
  return {
    values: Record.getSuccesses(read),
    errors: Record.getFailures(read),
  };
};
