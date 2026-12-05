import { AST_NODE_TYPES, type TSESTree } from "@typescript-eslint/utils";
import { createRule } from "../utils/create-rule.js";
import {
  errorReferences,
  find,
  type Handler,
  handlerListeners,
  isCall,
  isErrorIdentifier,
  isLogCall,
  within,
} from "../utils/handlers.js";
import { getSettings } from "../utils/settings.js";

/** The error itself, or the error as a value of an object or array argument (`{ err: error }`, `{ error }`). */
function passesError(argument: TSESTree.Node, handler: Handler): boolean {
  if (isErrorIdentifier(argument, handler)) return true;
  if (argument.type === AST_NODE_TYPES.ObjectExpression) {
    return argument.properties.some(
      (property) =>
        property.type === AST_NODE_TYPES.Property && isErrorIdentifier(property.value, handler),
    );
  }
  if (argument.type === AST_NODE_TYPES.ArrayExpression) {
    return argument.elements.some((element) => isErrorIdentifier(element, handler));
  }
  return false;
}

export const logErrorObject = createRule({
  name: "log-error-object",
  meta: {
    type: "problem",
    docs: {
      description:
        "Require log calls in an error handler to pass the error object, not only its message or its text",
      recommended: "error",
    },
    messages: {
      textOnly:
        'This log call keeps only the text of `{{name}}`, so the stack and cause are lost. Pass the error itself, e.g. `logger.error("what failed", {{name}})` or `{ err: {{name}} }`.',
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const settings = getSettings(context);
    return handlerListeners(
      context,
      (handler) => {
        const references = errorReferences(handler);
        if (references.length === 0) return;
        for (const call of find(handler.body, isCall)) {
          if (!isLogCall(call, settings)) continue;
          const mentions = references.some((reference) => within(reference, call));
          if (!mentions || call.arguments.some((argument) => passesError(argument, handler)))
            continue;
          context.report({ node: call, messageId: "textOnly", data: { name: handler.name! } });
        }
      },
      { promises: true },
    );
  },
});
