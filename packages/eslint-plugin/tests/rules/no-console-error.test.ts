import { noConsoleError } from "../../src/rules/no-console-error.js";
import { createRuleTester } from "../setup-rule-tester.js";

const ruleTester = createRuleTester();

ruleTester.run("no-console-error", noConsoleError, {
  valid: [
    "try { run(); } catch (error) { logger.error('run failed', error); }",
    "console.error('outside a handler');",
    "try { run(); } catch (error) { report(error); console; }",
    "try { run(); } catch (error) { output()[0].write(error); }",
    "try { run(); } catch (error) { getConsole().error(error); }",
    {
      code: "try { run(); } catch (error) { console.error(error); }",
      options: [{ objects: ["process.stderr"] }],
    },
  ],
  invalid: [
    {
      code: "try { run(); } catch (error) { console.error(error); }",
      errors: [{ messageId: "console", data: { call: "console.error" }, column: 32 }],
    },
    {
      code: "try { run(); } catch (error) { process.stderr.write(String(error)); }",
      errors: [{ messageId: "console", data: { call: "process.stderr.write" } }],
    },
    {
      code: "try { run(); } catch (error) { console['log'](error); }",
      errors: [{ messageId: "console", data: { call: "console" } }],
    },
    {
      code: "promise.catch(console.error); promise.catch((e) => console.warn(e));",
      errors: [{ messageId: "console" }],
    },
    {
      code: "try { run(); } catch (error) { out.write(error); }",
      options: [{ objects: ["out"] }],
      errors: [{ messageId: "console" }],
    },
  ],
});
