import { AST_NODE_TYPES, type TSESTree } from "@typescript-eslint/utils";
import { createRule } from "../utils/create-rule.js";
import {
  containsThrow,
  find,
  type Handler,
  handlerListeners,
  isEmptyHandler,
  isErrorIdentifier,
  usesError,
} from "../utils/handlers.js";

const COMPARISONS: ReadonlySet<string> = new Set(["===", "!==", "==", "!="]);
const DISCRIMINANTS: ReadonlySet<string> = new Set(["name", "code"]);

/** `error.name` or `error.code`: what code compares to tell errors apart. */
function isDiscriminant(node: TSESTree.Node, handler: Handler): boolean {
  return (
    node.type === AST_NODE_TYPES.MemberExpression &&
    !node.computed &&
    node.property.type === AST_NODE_TYPES.Identifier &&
    DISCRIMINANTS.has(node.property.name) &&
    isErrorIdentifier(node.object, handler)
  );
}

/** Whether the handler tells errors apart: `instanceof`, `isXxx(error)`, or a check of `error.name` / `error.code`. */
function narrows(handler: Handler): boolean {
  return (
    find(handler.body, (node): node is TSESTree.Node => {
      switch (node.type) {
        case AST_NODE_TYPES.BinaryExpression:
          return (
            (node.operator === "instanceof" && isErrorIdentifier(node.left, handler)) ||
            (COMPARISONS.has(node.operator) &&
              (isDiscriminant(node.left, handler) || isDiscriminant(node.right, handler)))
          );
        case AST_NODE_TYPES.SwitchStatement:
          return isDiscriminant(node.discriminant, handler);
        case AST_NODE_TYPES.CallExpression: {
          const callee =
            node.callee.type === AST_NODE_TYPES.MemberExpression
              ? node.callee.property
              : node.callee;
          return (
            callee.type === AST_NODE_TYPES.Identifier &&
            /^is[A-Z]/.test(callee.name) &&
            node.arguments.some((argument) => isErrorIdentifier(argument, handler))
          );
        }
        default:
          return false;
      }
    }).length > 0
  );
}

export const noBroadCatch = createRule({
  name: "no-broad-catch",
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow `catch` blocks that handle every error the same way, without telling errors apart or rethrowing",
      recommended: "warn",
    },
    messages: {
      broad:
        "This catch handles every error the same way, so unexpected failures (bugs, timeouts) end up looking like the expected one. Check the error type (`instanceof`, `error.code`) and rethrow what you did not expect.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    return handlerListeners(context, (handler) => {
      if (handler.name === null || isEmptyHandler(handler)) return;
      // A handler that swallows the error is no-swallowed-error's problem.
      if (!usesError(handler) || containsThrow(handler) || narrows(handler)) return;
      context.report({ node: handler.node, messageId: "broad" });
    });
  },
});
