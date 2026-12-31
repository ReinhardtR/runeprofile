import { Record, Result, Schema, SchemaIssue } from "effect";

const messageOf = SchemaIssue.makeFormatterDefault();

/** Tries what was typed as text and as a number, and empty as "nothing". */
const readField = (field: Schema.Decoder<unknown>, text: string) => {
  const read = Schema.decodeUnknownResult(field);
  const number = Number(text);
  const second = text === "" ? "" : Number.isNaN(number) ? text : number;
  return Result.orElse(read(text === "" ? null : text), () => read(second));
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
    errors: Record.map(Record.getFailures(read), ({ issue }) =>
      messageOf(issue),
    ),
  };
};
