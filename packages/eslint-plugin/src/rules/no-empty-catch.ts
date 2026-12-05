import { createRule } from "../utils/create-rule.js";

export const noEmptyCatch = createRule({
  name: "no-empty-catch",
  meta: {
    type: "problem",
    docs: {
      description: "Disallow `catch` blocks with no code",
      recommended: "error",
    },
    messages: {
      empty:
        "An empty catch block hides the error: nothing logs it and nothing sees it fail. Log it with context, rethrow it, or handle it in code.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    return {
      CatchClause(node) {
        if (node.body.body.length > 0) return;
        context.report({ node, messageId: "empty" });
      },
    };
  },
});
