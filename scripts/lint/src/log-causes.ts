import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

const LOGS = new Set(["logError", "logWarning", "logFatal"]);

/** `Effect.catch`, `Effect.tapError` and more, but not `Effect.catchCause`. */
const givesError = (name: string) =>
  /^(catch|tapError|tapDefect|mapError|orElse)/.test(name) &&
  !name.includes("Cause");

/** The name of what is called, as in `Effect.logError(…)`. */
const calledOnEffect = ({ callee }: ESTree.CallExpression) =>
  callee.type === "MemberExpression" &&
  callee.object.type === "Identifier" &&
  callee.object.name === "Effect" &&
  callee.property.type === "Identifier"
    ? callee.property.name
    : "";

/** Whether this function is what handles the error of an effect. */
const handlesError = (handler: ESTree.Node): boolean => {
  const { parent } = handler;
  if (parent?.type === "CallExpression") {
    const name = calledOnEffect(parent);
    return givesError(name) || (name.startsWith("fn") && handlesError(parent));
  }
  // `Effect.catchTags({ Down: (error) => … })`
  return (
    (parent?.type === "Property" || parent?.type === "ObjectExpression") &&
    handlesError(parent)
  );
};

/** An error on its own has no stack and no cause in the log. */
export const logCauses = defineRule({
  meta: {
    type: "problem",
    messages: {
      bare: "Log `{{name}}` with `Cause.fail` or `Cause.die` around it, or the log doesn't say why it failed.",
    },
  },
  create: ({ sourceCode, report }) => ({
    CallExpression: (node) => {
      if (!LOGS.has(calledOnEffect(node))) return;
      for (const logged of node.arguments) {
        if (logged.type !== "Identifier") continue;
        const definition = sourceCode
          .getScope(logged)
          .references.find(({ identifier }) => identifier === logged)?.resolved
          ?.defs[0];
        if (definition?.type === "Parameter" && handlesError(definition.node)) {
          const data = { name: logged.name };
          report({ node: logged, messageId: "bare", data });
        }
      }
    },
  }),
});
