import { Formatter, Record, Schema } from "effect";

type Line = { readonly [field: string]: unknown };

const HIDDEN = "<redacted>";

/** Names of settings, headers and fields that have a secret in them. */
const SECRET_NAME =
  /(?:authorization|cookies?|tokens?|secret|password|webhook(?:_url)?|api[-_]?key)$/i;

/**
 * What a secret looks like in a text. Anyone can make us log a long text, so
 * none of these may look at the same part again and again.
 */
const SECRETS: ReadonlyArray<readonly [RegExp, string]> = [
  // Whoever has the id of an account can sync as that player. The plugin makes
  // them with SHA-1, in Base64. In a path they are encoded.
  [/(?:[\w+/-]|%2[bf]){27}(?:=|%3d)/gi, "(account id)"],
  // Whoever has the address can post there.
  [/(webhooks(?:\/|%2f))[\w/%.-]+/gi, `$1${HIDDEN}`],
  [
    /((?:authorization|cookie)["'\\\s]*[:=]["'\\\s]*)(?:\[[^\]]*|[^"\\\n]+)/gi,
    `$1${HIDDEN}`,
  ],
  [
    /((?:token|secret|password|api[-_]?key)["'\\\s]*[:=]["'\\\s]*)(?:\[[^\]]*|[^"'\\\s&,;]+)/gi,
    `$1${HIDDEN}`,
  ],
  [/\b(Bot|Bearer|Basic) +[\w.~+/=-]{8,}/gi, `$1 ${HIDDEN}`],
  [/(__Host-[\w-]{1,40}=)[^"\\\s;]+/g, `$1${HIDDEN}`],
  // The password in the address of a database.
  [/(:\/\/[^\s/:@]*:)[^\s/@]+@/g, `$1${HIDDEN}@`],
];

/** In characters. Cloudflare takes 256 KB for everything one request logs. */
export const MAX_LINE = 32_000;

const isLine = Schema.is(Schema.Record(Schema.String, Schema.Unknown));
const parse = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown));

/** Each field gets the same share, so a long one can't push out the others. */
const shorten = (line: Line): Line => {
  if (JSON.stringify(line).length <= MAX_LINE) return line;
  // Twice, as each character can need a backslash in front of it.
  const share = Math.floor(MAX_LINE / Record.size(line) / 2) - 20;
  return Record.map(line, (value) => {
    const text = JSON.stringify(value);
    return text.length <= share ? value : `${text.slice(0, share)}…`;
  });
};

/**
 * Every line goes through this, right before it is written. We never log a
 * secret on purpose, but errors and strange requests can have them anywhere.
 */
export const make = (settings: object) => {
  const ownSecrets = Object.entries(settings).flatMap(([name, value]) =>
    SECRET_NAME.test(name) && typeof value === "string" && value !== ""
      ? [value]
      : [],
  );
  const hide = (text: string) =>
    SECRETS.reduce(
      (text, [secret, instead]) => text.replaceAll(secret, instead),
      ownSecrets.reduce((text, own) => text.replaceAll(own, HIDDEN), text),
    );

  const hideIn = (value: unknown): unknown => {
    if (typeof value === "string") return hide(value);
    if (Array.isArray(value)) return value.map(hideIn);
    return isLine(value) ? hideInFields(value) : value;
  };
  const hideInFields = (fields: Line): Line =>
    Object.fromEntries(
      Object.entries(fields).map(([name, value]) => [
        hide(name),
        SECRET_NAME.test(name) ? HIDDEN : hideIn(value),
      ]),
    );

  return (line: Line): Line => {
    // Lets everything hide or shorten itself, however deep it is. What is left
    // is only data.
    const data = parse(Formatter.formatJson(line));
    return shorten(isLine(data) ? hideInFields(data) : {});
  };
};
