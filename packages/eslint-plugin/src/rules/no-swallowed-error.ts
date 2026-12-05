import { createRule } from "../utils/create-rule.js";
import { containsThrow, handlerListeners, isEmptyHandler, usesError } from "../utils/handlers.js";

export const noSwallowedError = createRule({
  name: "no-swallowed-error",
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow error handlers that neither use the caught error nor throw, including promise `.catch` callbacks",
      recommended: "error",
    },
    messages: {
      swallowed:
        "This handler swallows the error: it never reads it and never throws. Log it, rethrow it, or pass it on, so the failure stays visible.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    return handlerListeners(
      context,
      (handler) => {
        // An empty `catch` clause is no-empty-catch's problem.
        if (handler.kind === "catch" && isEmptyHandler(handler)) return;
        if (usesError(handler) || containsThrow(handler)) return;
        context.report({ node: handler.node, messageId: "swallowed" });
      },
      { promises: true },
    );
  },
});
