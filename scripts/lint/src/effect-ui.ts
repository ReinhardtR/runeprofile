import type { ESTree, SourceCode } from "@oxlint/plugins";

type Node = ESTree.Node;
type Fn = ESTree.ArrowFunctionExpression | ESTree.Function;

/** Rules that Effect will ship itself. Delete ours when it does. */
export const upstream = (issue: number) => ({
  url: `https://github.com/Effect-TS/tsgo/issues/${issue}`,
});

export const isFunction = (node: Node): node is Fn =>
  node.type === "ArrowFunctionExpression" ||
  node.type === "FunctionExpression" ||
  node.type === "FunctionDeclaration";

export const functionAround = (node: Node): Fn | undefined => {
  for (let at = node.parent; at; at = at.parent) {
    if (isFunction(at)) return at;
  }
  return undefined;
};

/** `map` of `xs.map(…)`, and `Array` of `Array.map(…)` as `object`. */
export const methodCall = (node: Node | null | undefined) =>
  node?.type === "CallExpression" &&
  node.callee.type === "MemberExpression" &&
  node.callee.property.type === "Identifier" &&
  !node.callee.computed
    ? {
        call: node,
        object: node.callee.object,
        name: node.callee.property.name,
        property: node.callee.property,
        args: node.arguments,
      }
    : undefined;

export type MethodCall = NonNullable<ReturnType<typeof methodCall>>;

/** The calls on one builder, the last one first: `h.li.key(id).on(…)`. */
export const chainOf = (node: Node | null | undefined): Array<MethodCall> => {
  const last = methodCall(node);
  return last ? [last, ...chainOf(last.object)] : [];
};

export const textOf = (node: Node | null | undefined) =>
  node?.type === "Literal" && typeof node.value === "string"
    ? node.value
    : undefined;

export const propertyOf = (node: Node | null | undefined, name: string) =>
  node?.type === "ObjectExpression"
    ? node.properties.find(
        (property) =>
          property.type === "Property" && nameOfProperty(property) === name,
      )
    : undefined;

export const valueOf = (node: Node | null | undefined, name: string) => {
  const property = propertyOf(node, name);
  return property?.type === "Property" ? property.value : undefined;
};

export const nameOfProperty = ({
  key,
  computed,
}: {
  readonly key: Node;
  readonly computed: boolean;
}) => (key.type === "Identifier" && !computed ? key.name : textOf(key));

export const hasSpread = (node: ESTree.ObjectExpression) =>
  node.properties.some(({ type }) => type === "SpreadElement");

/** `Card` and options, of `Card(h, { … })`: a component or a view function. */
export const viewCall = (node: Node) => {
  if (node.type !== "CallExpression") return undefined;
  const [h, options] = node.arguments;
  if (h?.type !== "Identifier" || h.name !== "h") return undefined;
  const name = nameOfCallee(node.callee);
  return name !== undefined && /^[A-Z]/.test(name)
    ? { name, options }
    : undefined;
};

/** `Card`, or `CARDS` when it is one of several: `CARDS[kind]`. */
const nameOfCallee = (callee: Node) => {
  const at =
    callee.type === "MemberExpression" && callee.computed
      ? callee.object
      : callee;
  return at.type === "Identifier" ? at.name : undefined;
};

/** A component gets its props or its drawing by name. */
export const childCall = (node: Node) => {
  const call = viewCall(node);
  return call?.options?.type === "ObjectExpression" &&
    (propertyOf(call.options, "props") || propertyOf(call.options, "view"))
    ? { name: call.name, options: call.options }
    : undefined;
};

export const variableOf = (sourceCode: SourceCode, node: Node) =>
  sourceCode
    .getScope(node)
    .references.find(({ identifier }) => identifier === node)?.resolved ??
  undefined;

const isArrayModule = (node: Node) =>
  node.type === "Identifier" && /^(Array|Arr)$/.test(node.name);

/**
 * The list a function draws a row for. `Option.map` and the like are no lists,
 * and `Array.makeBy` has no items, only places.
 */
export const listOf = (fn: Fn) => {
  const { parent } = fn;
  const by = methodCall(parent);
  if (!by || !["map", "flatMap", "from", "makeBy"].includes(by.name)) {
    return undefined;
  }
  const isModule = isArrayModule(by.object);
  if (
    !isModule &&
    by.object.type === "Identifier" &&
    /^[A-Z][a-z]/.test(by.object.name)
  ) {
    return undefined;
  }
  return {
    items: isModule ? (by.args[0] === fn ? undefined : by.args[0]) : by.object,
    isByPlace: by.name === "makeBy" || by.name === "from",
  };
};

/** Written out in the code, so it can't change while the page is open. */
export const isFixed = (
  sourceCode: SourceCode,
  node: Node | null | undefined,
): boolean => {
  if (node?.type === "ArrayExpression") {
    return node.elements.every((item) => item?.type !== "SpreadElement");
  }
  if (node?.type === "TSAsExpression" || node?.type === "TSSatisfiesExpression")
    return isFixed(sourceCode, node.expression);
  if (node?.type !== "Identifier") return false;
  const variable = variableOf(sourceCode, node);
  const definition = variable?.defs[0]?.node;
  return (
    variable !== undefined &&
    /^(module|global)$/.test(variable.scope.type) &&
    definition?.type === "VariableDeclarator" &&
    isFixed(sourceCode, definition.init)
  );
};
