import { AST_NODE_TYPES, type TSESTree } from "@typescript-eslint/utils";
import { createRule } from "../utils/create-rule.js";
import {
  find,
  type Handler,
  handlerListeners,
  isErrorIdentifier,
  isThrow,
} from "../utils/handlers.js";

/** `{ cause: error }` (or any `cause` property) among the arguments, or the error itself as an argument. */
function linksCause(argument: TSESTree.CallExpressionArgument, handler: Handler): boolean {
  if (isErrorIdentifier(argument, handler)) return true;
  return (
    argument.type === AST_NODE_TYPES.ObjectExpression &&
    argument.properties.some(
      (property) =>
        property.type === AST_NODE_TYPES.Property &&
        ((!property.computed &&
          property.key.type === AST_NODE_TYPES.Identifier &&
          property.key.name === "cause") ||
          (property.key.type === AST_NODE_TYPES.Literal && property.key.value === "cause")),
    )
  );
}

export const requireErrorCause = createRule({
  name: "require-error-cause",
  meta: {
    type: "problem",
    docs: {
      description:
        "Require errors thrown from an error handler to keep the caught error as their `cause`",
      recommended: "error",
    },
    messages: {
      missingCause:
        "This new error drops the error it replaces, with its stack and message. Pass it as the cause: `new {{type}}(message, { cause: {{name}} })`.",
      missingBinding:
        "This new error drops the error it replaces, and the catch does not bind it. Write `catch (error)` and pass `{ cause: error }`.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    return handlerListeners(
      context,
      (handler) => {
        // A destructured binding (`catch ({ message })`) has no error object left to pass on.
        if (handler.param !== null && handler.name === null) return;
        for (const statement of find(handler.body, isThrow, {
          skipFunctions: true,
          skipCatch: true,
        })) {
          const thrown = statement.argument;
          if (thrown.type !== AST_NODE_TYPES.NewExpression) continue;
          if (thrown.arguments.some((argument) => linksCause(argument, handler))) continue;
          const type =
            thrown.callee.type === AST_NODE_TYPES.Identifier ? thrown.callee.name : "Error";
          if (handler.name === null) {
            context.report({ node: thrown, messageId: "missingBinding" });
          } else {
            context.report({
              node: thrown,
              messageId: "missingCause",
              data: { type, name: handler.name },
            });
          }
        }
      },
      { promises: true },
    );
  },
});
