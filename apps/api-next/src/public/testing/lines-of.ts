import { Array, Predicate } from "effect";

type Fields = { readonly [key: string]: unknown };

const fields = (value: unknown): Fields =>
  Predicate.isReadonlyObject(value) ? value : {};
const list = (value: unknown): ReadonlyArray<unknown> =>
  Array.isArray(value) ? value : [];
const entries = (value: unknown) => Object.entries(fields(value));

const text = (value: unknown) =>
  typeof value === "string" ? value : JSON.stringify(value);

/**
 * An OpenAPI document as one line for every fact someone can depend on, like
 * `get /v1/clans/{name} 200 .members[].username: string`. When all lines of one
 * document are in another, nothing they rely on is gone.
 */
export const linesOf = (document: unknown): ReadonlySet<string> => {
  const root = fields(document);

  const resolve = (schema: unknown): Fields => {
    const { $ref: ref } = fields(schema);
    if (typeof ref !== "string") return fields(schema);
    const target = ref
      .split("/")
      .slice(1)
      .reduce<Fields>((at, key) => fields(at[key]), root);
    return resolve(target);
  };

  const describe = (path: string, unresolved: unknown): Array<string> => {
    const schema = resolve(unresolved);
    const variants = [...list(schema["anyOf"]), ...list(schema["oneOf"])];
    if (variants.length > 0) {
      return variants.flatMap((variant) =>
        describe(`${path}${nameOf(variant)}`, variant),
      );
    }
    const required = list(schema["required"]);
    return [
      ...list(schema["allOf"]).flatMap((part) => describe(path, part)),
      ...(schema["nullable"] === true ? [`${path}: null`] : []),
      ...(schema["type"] === undefined
        ? []
        : [`${path}: ${text(schema["type"])}`]),
      ...list(schema["enum"]).map((value) => `${path}: ${text(value)}`),
      ...["minimum", "maximum", "maxLength", "default", "format"]
        .filter((key) => schema[key] !== undefined)
        .map((key) => `${path}: ${key} ${text(schema[key])}`),
      ...entries(schema["properties"]).flatMap(([key, value]) =>
        describe(`${path}.${key}${required.includes(key) ? "" : "?"}`, value),
      ),
      ...(schema["items"] === undefined
        ? []
        : describe(`${path}[]`, schema["items"])),
      ...(Predicate.isReadonlyObject(schema["additionalProperties"])
        ? describe(`${path}[key]`, schema["additionalProperties"])
        : []),
    ];
  };

  /** `(level_up)`, for one that says what it is. */
  const nameOf = (variant: unknown) => {
    const { type, kind } = fields(resolve(variant)["properties"]);
    const [name] = list(fields(type ?? kind)["enum"]);
    return typeof name === "string" ? `(${name})` : "";
  };

  const lines = entries(root["paths"]).flatMap(([path, methods]) =>
    entries(methods).flatMap(([method, value]) => {
      const operation = fields(value);
      const parameters = list(operation["parameters"]).flatMap((parameter) => {
        const { name, required, schema } = fields(parameter);
        const mark = required === true ? "" : "?";
        return describe(`${method} ${path} ${text(name)}${mark}`, schema);
      });
      const responses = entries(operation["responses"]).flatMap(
        ([status, response]) =>
          entries(fields(response)["content"]).flatMap(([type, content]) => [
            `${method} ${path} ${status} ${type}`,
            ...describe(
              `${method} ${path} ${status} `,
              fields(content)["schema"],
            ),
          ]),
      );
      return [...parameters, ...responses];
    }),
  );
  return new Set(lines);
};
