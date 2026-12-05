import { noGenericError } from "../../src/rules/no-generic-error.js";
import { createRuleTester } from "../setup-rule-tester.js";

const ruleTester = createRuleTester();

ruleTester.run("no-generic-error", noGenericError, {
  valid: [
    "throw new OrderNotFoundError(id);",
    "throw error;",
    "throw errors.Error('x');",
    "throw createError('x');",
    "const error = new Error('built, not thrown');",
    { code: "throw new Error('x');", options: [{ genericErrors: ["Exception"] }] },
  ],
  invalid: [
    {
      code: "throw new Error('order not found');",
      errors: [{ messageId: "generic", data: { type: "Error" }, column: 7 }],
    },
    { code: "throw Error('order not found');", errors: [{ messageId: "generic" }] },
    {
      code: "throw new TypeError('bad input');",
      options: [{ genericErrors: ["Error", "TypeError"] }],
      errors: [{ messageId: "generic", data: { type: "TypeError" } }],
    },
  ],
});
