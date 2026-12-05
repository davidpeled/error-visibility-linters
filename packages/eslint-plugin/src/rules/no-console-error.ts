import { AST_NODE_TYPES } from "@typescript-eslint/utils";
import { createRule } from "../utils/create-rule.js";
import { dottedName, find, handlerListeners, isCall } from "../utils/handlers.js";

type Options = [{ objects?: string[] }];

export const noConsoleError = createRule<Options, "console">({
  name: "no-console-error",
  meta: {
    type: "suggestion",
    docs: {
      description: "Disallow reporting caught errors through `console` instead of the logger",
      recommended: "warn",
    },
    messages: {
      console:
        "`{{call}}` writes the error where log collection, levels and context do not reach it. Use the application logger instead.",
    },
    defaultOptions: [{ objects: ["console", "process.stderr", "process.stdout"] }],
    schema: [
      {
        type: "object",
        properties: {
          objects: {
            type: "array",
            items: { type: "string" },
            description:
              "Objects whose methods write to the console, e.g. `console` or `process.stderr`.",
          },
        },
        additionalProperties: false,
      },
    ],
  },
  defaultOptions: [{ objects: ["console", "process.stderr", "process.stdout"] }],
  create(context, [options]) {
    const objects = new Set(options.objects ?? ["console", "process.stderr", "process.stdout"]);
    return handlerListeners(
      context,
      (handler) => {
        for (const call of find(handler.body, isCall)) {
          if (call.callee.type !== AST_NODE_TYPES.MemberExpression) continue;
          const object = dottedName(call.callee.object);
          if (object === null || !objects.has(object)) continue;
          const written = dottedName(call.callee) ?? object;
          context.report({ node: call, messageId: "console", data: { call: written } });
        }
      },
      { promises: true },
    );
  },
});
