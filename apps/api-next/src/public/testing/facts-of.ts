import { Predicate } from "effect";

type Fields = { readonly [key: string]: unknown };

const fieldsOf = (value: unknown): Fields =>
  Predicate.isReadonlyObject(value) ? value : {};

const isNull = (schema: unknown) => fieldsOf(schema)["type"] === "null";

/**
 * An OpenAPI document as one line for everything in it, like
 * `/paths/~/clans/{name}/get/summary = "Information"`. What only differs in how
 * it's written down gives the same lines: `nullable` is the old way for a value
 * that can be null, and `example` for one of the `examples`.
 */
export const factsOf = (document: unknown): ReadonlySet<string> => {
  const root = fieldsOf(document);
  const schemas = fieldsOf(fieldsOf(root["components"])["schemas"]);

  const describe = (path: string, value: unknown): ReadonlyArray<string> => {
    if (Array.isArray(value)) {
      return path.endsWith("/required") || path.endsWith("/enum")
        ? value.map((item) => `${path} has ${JSON.stringify(item)}`)
        : value.flatMap((item, i) => describe(`${path}/${i}`, item));
    }
    if (!Predicate.isReadonlyObject(value)) {
      return [`${path} = ${JSON.stringify(value)}`];
    }
    const { nullable, example, anyOf, ...rest } = fieldsOf(value);
    const variants = Array.isArray(anyOf) ? anyOf : [];
    const real = variants.filter((variant) => !isNull(variant));
    const target = String(rest["$ref"]).split("/").at(-1) ?? "";
    const canBeNull =
      real.length < variants.length ||
      nullable === true ||
      fieldsOf(schemas[target])["nullable"] === true;
    return [
      // Someone's code can go by the order of the fields of a shape.
      ...(path.endsWith("/properties") && Object.keys(rest).length > 0
        ? [`${path} are ${Object.keys(rest).join(", ")}`]
        : []),
      ...(canBeNull ? [`${path} can be null`] : []),
      ...(example === undefined ? [] : describe(`${path}/examples/0`, example)),
      ...(real.length === 1
        ? describe(path, real[0])
        : describe(`${path}/anyOf`, real)),
      ...Object.entries(rest).flatMap(([key, field]) =>
        describe(`${path}/${key}`, field),
      ),
    ];
  };

  return new Set(describe("", root));
};
