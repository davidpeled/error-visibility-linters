import { AST_NODE_TYPES } from "@typescript-eslint/utils";
import { createRule } from "../utils/create-rule.js";

type Options = [{ genericErrors?: string[] }];

export const noGenericError = createRule<Options, "generic">({
  name: "no-generic-error",
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow throwing the generic `Error`; throw an error type that names the failure",
      recommended: "warn",
    },
    messages: {
      generic:
        "A plain `{{type}}` cannot be told apart in logs, alerts or `catch` blocks. Throw a specific error class (e.g. `class OrderNotFoundError extends Error`) with a stable name or code.",
    },
    defaultOptions: [{ genericErrors: ["Error"] }],
    schema: [
      {
        type: "object",
        properties: {
          genericErrors: {
            type: "array",
            items: { type: "string" },
            description: "Error constructors that are too generic to throw.",
          },
        },
        additionalProperties: false,
      },
    ],
  },
  defaultOptions: [{ genericErrors: ["Error"] }],
  create(context, [options]) {
    const generic = new Set(options.genericErrors ?? ["Error"]);
    return {
      ThrowStatement(node) {
        const thrown = node.argument;
        if (
          thrown.type !== AST_NODE_TYPES.NewExpression &&
          thrown.type !== AST_NODE_TYPES.CallExpression
        ) {
          return;
        }
        if (thrown.callee.type !== AST_NODE_TYPES.Identifier || !generic.has(thrown.callee.name))
          return;
        context.report({ node: thrown, messageId: "generic", data: { type: thrown.callee.name } });
      },
    };
  },
});
