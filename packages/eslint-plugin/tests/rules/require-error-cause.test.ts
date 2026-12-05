import { requireErrorCause } from "../../src/rules/require-error-cause.js";
import { createRuleTester } from "../setup-rule-tester.js";

const ruleTester = createRuleTester();

ruleTester.run("require-error-cause", requireErrorCause, {
  valid: [
    "try { run(); } catch (error) { throw new RunError('run failed', { cause: error }); }",
    "try { run(); } catch (error) { throw new RunError('run failed', { 'cause': error, id }); }",
    "try { run(); } catch (error) { throw new DatabaseError(error); }",
    "try { run(); } catch (error) { throw error; }",
    "try { run(); } catch (error) { throw wrap(error); }",
    "try { run(); } catch (error) { const fail = () => { throw new Error('later'); }; report(error, fail); }",
    "try { run(); } catch ({ message }) { throw new RunError(message); }",
    "throw new Error('outside a handler');",
    "promise.catch((error) => { throw new LoadError('load failed', { cause: error }); });",
  ],
  invalid: [
    {
      code: "try { run(); } catch (error) { throw new RunError('run failed'); }",
      errors: [
        { messageId: "missingCause", data: { type: "RunError", name: "error" }, column: 38 },
      ],
    },
    {
      code: "try { run(); } catch (error) { throw new RunError(error.message); }",
      errors: [{ messageId: "missingCause" }],
    },
    {
      code: "try { run(); } catch (err) { throw new RunError(`run failed: ${err}`, { id: 1 }); }",
      errors: [{ messageId: "missingCause", data: { type: "RunError", name: "err" } }],
    },
    {
      code: "try { run(); } catch (error) { throw new errors.RunError('x', { [cause]: error }); }",
      errors: [{ messageId: "missingCause", data: { type: "Error", name: "error" } }],
    },
    {
      code: "try { run(); } catch (error) { if (error) { throw new RunError('x', ...rest); } }",
      errors: [{ messageId: "missingCause" }],
    },
    {
      code: "try { run(); } catch { throw new RunError('run failed'); }",
      errors: [{ messageId: "missingBinding" }],
    },
    {
      code: "promise.catch((error) => { throw new LoadError('load failed'); });",
      errors: [{ messageId: "missingCause" }],
    },
    {
      code: "try { a(); } catch (outer) { try { b(); } catch (inner) { throw new BError('b', { cause: inner }); } throw new AError('a'); }",
      errors: [{ messageId: "missingCause", data: { type: "AError", name: "outer" } }],
    },
  ],
});
