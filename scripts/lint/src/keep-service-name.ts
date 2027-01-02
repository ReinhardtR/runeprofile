import type { ESTree } from "@oxlint/plugins";
import { defineRule } from "@oxlint/plugins";

const isServiceName = (name: string) => /^[A-Z]/.test(name);

/** `Names`, `HttpClient.HttpClient` and `NamesSql.make`. */
const isService = (node: ESTree.Node | null | undefined): boolean => {
  if (node?.type === "Identifier") return isServiceName(node.name);
  return (
    node?.type === "MemberExpression" &&
    node.object.type === "Identifier" &&
    node.property.type === "Identifier" &&
    isServiceName(node.object.name) &&
    (node.property.name === "make" || isServiceName(node.property.name))
  );
};

/** `Names` in `Names.use(…)`. */
const usedBy = ({ callee }: ESTree.CallExpression) =>
  callee.type === "MemberExpression" &&
  callee.property.type === "Identifier" &&
  callee.property.name === "use"
    ? callee.object
    : null;

const isCalledOrYielded = (node: ESTree.Node) =>
  (node.parent?.type === "CallExpression" && node.parent.callee === node) ||
  (node.parent?.type === "YieldExpression" && node.parent.delegate);

/**
 * `yield* post(milestones)` doesn't say that it goes to Discord:
 * `yield* activityMessages.post(milestones)` does.
 */
export const keepServiceName = defineRule({
  meta: {
    type: "suggestion",
    messages: {
      bare: "`{{name}}` was taken out of its service. Call it on a variable with the name of the service.",
    },
  },
  create: ({ sourceCode, report }) => {
    /** Follows a variable to the `yield*` it came from. */
    const holdsService = (node: ESTree.Node | null): boolean => {
      if (node?.type === "YieldExpression") return isService(node.argument);
      if (node?.type !== "Identifier") return false;
      const variable = sourceCode
        .getScope(node)
        .references.find(({ identifier }) => identifier === node)?.resolved;
      const declaration = variable?.defs[0]?.node;
      return (
        declaration?.type === "VariableDeclarator" &&
        declaration.id.type === "Identifier" &&
        holdsService(declaration.init)
      );
    };

    const reportBare = (declaration: ESTree.Node) => {
      for (const variable of sourceCode.getDeclaredVariables(declaration)) {
        for (const { identifier } of variable.references) {
          if (!isCalledOrYielded(identifier)) continue;
          const data = { name: variable.name };
          report({ node: identifier, messageId: "bare", data });
        }
      }
    };

    return {
      /** `const { post } = service` and `const post = service.post`. */
      VariableDeclarator: (node) => {
        const { id, init } = node;
        const member = init?.type === "MemberExpression" ? init.object : null;
        if (holdsService(id.type === "ObjectPattern" ? init : member)) {
          reportBare(node);
        }
      },
      /** `Service.use(({ post }) => …)`, and as in `Effect.flatMap(Service, …)`. */
      ArrowFunctionExpression: (node) => {
        const call = node.parent;
        if (
          node.params[0]?.type === "ObjectPattern" &&
          call.type === "CallExpression" &&
          (isService(call.arguments[0]) || isService(usedBy(call)))
        ) {
          reportBare(node);
        }
      },
    };
  },
});
