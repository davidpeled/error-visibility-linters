import { noEmptyCatch } from "../../src/rules/no-empty-catch.js";
import { createRuleTester } from "../setup-rule-tester.js";

const ruleTester = createRuleTester();

ruleTester.run("no-empty-catch", noEmptyCatch, {
  valid: [
    "try { run(); } catch (error) { logger.error('run failed', error); }",
    "try { run(); } catch { recover(); }",
    "try { run(); } finally { cleanup(); }",
    // Promise callbacks are no-swallowed-error's job.
    "promise.catch(() => {});",
  ],
  invalid: [
    {
      code: "try { run(); } catch (error) {}",
      errors: [{ messageId: "empty", line: 1, column: 16 }],
    },
    { code: "try { run(); } catch {}", errors: [{ messageId: "empty" }] },
    {
      code: "try { run(); } catch (error) {\n  // ignore\n}",
      errors: [{ messageId: "empty" }],
    },
    {
      code: "try { a(); } catch (outer) { try { b(); } catch (inner) {} logger.error('a', outer); }",
      errors: [{ messageId: "empty", column: 43 }],
    },
  ],
});
