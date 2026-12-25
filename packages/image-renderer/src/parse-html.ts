/** The element shape satori takes in place of a React element. */
export type ImageElement = {
  type: string;
  props: {
    style?: Record<string, string>;
    src?: string | ArrayBuffer;
    width?: number;
    height?: number;
    children: (ImageElement | string)[];
  };
};

const TOKEN = /<(\/?)([a-z]+)((?:\s+[a-z]+="[^"]*")*)\s*(\/?)>|([^<]+)/y;
const ATTRIBUTE = /\s([a-z]+)="([^"]*)"/g;
/** A semicolon, unless it sits inside parentheses like a data URI's. */
const DECLARATION_END = /;(?![^(]*\))/;

const ENTITIES: Record<string, string> = {
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&amp;": "&",
};

/** Makes text safe to put between tags or in an attribute. */
export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const unescapeHtml = (text: string) =>
  text.replace(/&(?:lt|gt|quot|amp);/g, (entity) => ENTITIES[entity]!);

function parseStyle(css: string): Record<string, string> {
  const style: Record<string, string> = {};
  for (const declaration of css.split(DECLARATION_END)) {
    const colon = declaration.indexOf(":");
    if (colon === -1) continue;
    const property = declaration
      .slice(0, colon)
      .trim()
      .replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
    style[property] = declaration.slice(colon + 1).trim();
  }
  return style;
}

function parseProps(type: string, attributes: string): ImageElement["props"] {
  const props: ImageElement["props"] = { children: [] };
  for (const [, name, raw] of attributes.matchAll(ATTRIBUTE)) {
    const value = unescapeHtml(raw!);
    if (name === "style") props.style = parseStyle(value);
    else if (name === "src") props.src = value;
    else if (name === "width" || name === "height") props[name] = Number(value);
    else throw new Error(`Unsupported attribute "${name}" on <${type}>`);
  }
  if (type === "img" && !(props.src && props.width && props.height)) {
    throw new Error("<img> needs a src, a width and a height");
  }
  return props;
}

/**
 * Parses the HTML our own templates produce: one root element, lowercase
 * tags, double-quoted `style`, `src`, `width` and `height` attributes, and
 * a self-closing `<img />`. Anything else throws rather than being guessed
 * at, so a typo in a template fails a test instead of drawing a broken
 * image.
 *
 * Whitespace between tags is dropped. satori would lay it out as an
 * invisible flex child, which adds a `gap` and throws off `space-between`.
 */
export function parseHtml(html: string): ImageElement {
  const source = html.trim();
  const open: ImageElement[] = [];
  let root: ImageElement | undefined;

  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < source.length) {
    const at = TOKEN.lastIndex;
    const fail = (reason: string) =>
      new Error(`${reason} at "${source.slice(at, at + 40)}"`);

    const token = TOKEN.exec(source);
    if (!token) throw fail("Unsupported HTML");
    const [, closing, type, attributes, selfClosing, text] = token;
    const parent = open.at(-1);

    if (text !== undefined) {
      if (!text.trim()) continue;
      if (!parent) throw fail("Text outside an element");
      parent.props.children.push(unescapeHtml(text));
    } else if (closing) {
      if (parent?.type !== type) throw fail("Mismatched closing tag");
      open.pop();
    } else {
      if (!parent && root) throw fail("More than one root element");
      const element = { type: type!, props: parseProps(type!, attributes!) };
      parent?.props.children.push(element);
      root ??= element;
      if (!selfClosing) open.push(element);
    }
  }

  if (!root || open.length > 0) throw new Error("Unclosed or empty HTML");
  return root;
}
