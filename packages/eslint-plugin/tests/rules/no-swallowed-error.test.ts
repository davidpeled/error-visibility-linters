import { noSwallowedError } from "../../src/rules/no-swallowed-error.js";
import { createRuleTester } from "../setup-rule-tester.js";

const ruleTester = createRuleTester();

ruleTester.run("no-swallowed-error", noSwallowedError, {
  valid: [
    "try { run(); } catch (error) { logger.error('run failed', error); }",
    "try { run(); } catch (error) { return Result.fail(error); }",
    "try { run(); } catch (error) { throw new RunError('run failed', { cause: error }); }",
    "try { run(); } catch { throw new RunError('run failed'); }",
    "try { run(); } catch ({ message }) { report(message); }",
    "try { run(); } catch (error) { setTimeout(() => report(error)); }",
    // Empty catch clauses are no-empty-catch's job.
    "try { run(); } catch (error) {}",
    "promise.catch((error) => logger.error('failed', error));",
    "promise.catch(function (error) { report(error); });",
    "promise.catch((error) => { throw new LoadError('load failed', { cause: error }); });",
    "promise.catch(handleError);",
    "promise.then(onValue, () => null);",
    "promise[`catch`](() => null);",
  ],
  invalid: [
    {
      code: "try { run(); } catch (error) { return null; }",
      errors: [{ messageId: "swallowed", line: 1, column: 16 }],
    },
    { code: "try { run(); } catch { return false; }", errors: [{ messageId: "swallowed" }] },
    {
      code: "try { run(); } catch (error) { logger.error('run failed'); }",
      errors: [{ messageId: "swallowed" }],
    },
    {
      code: "try { run(); } catch (error) { setTimeout(() => { throw new Error('x'); }); }",
      errors: [{ messageId: "swallowed" }],
    },
    {
      code: "try { run(); } catch ({ message }) { retry(); }",
      errors: [{ messageId: "swallowed" }],
    },
    { code: "promise.catch(() => {});", errors: [{ messageId: "swallowed", column: 15 }] },
    { code: "promise.catch(() => null);", errors: [{ messageId: "swallowed" }] },
    { code: "promise.catch((error) => undefined);", errors: [{ messageId: "swallowed" }] },
    {
      code: "promise.catch(function named() { return []; });",
      errors: [{ messageId: "swallowed" }],
    },
  ],
});
