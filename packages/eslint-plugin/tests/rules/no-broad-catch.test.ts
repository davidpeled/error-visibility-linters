import { noBroadCatch } from "../../src/rules/no-broad-catch.js";
import { createRuleTester } from "../setup-rule-tester.js";

const ruleTester = createRuleTester();

ruleTester.run("no-broad-catch", noBroadCatch, {
  valid: [
    "try { run(); } catch (error) { if (error instanceof NotFoundError) return null; throw error; }",
    "try { run(); } catch (error) { if (!(error instanceof NotFoundError)) throw error; return null; }",
    "try { run(); } catch (error) { if (error instanceof NotFoundError) { logger.warn('missing', error); return null; } }",
    "try { run(); } catch (error) { if (error.code === 'ENOENT') return null; logger.error('x', error); }",
    "try { run(); } catch (error) { if ('ENOENT' !== error.code) report(error); }",
    "try { run(); } catch (error) { switch (error.name) { case 'AbortError': return; default: report(error); } }",
    "try { run(); } catch (error) { if (isAxiosError(error)) return report(error); }",
    "try { run(); } catch (error) { if (axios.isAxiosError(error)) return report(error); }",
    "try { run(); } catch (error) { logger.error('x', error); throw new RunError('x', { cause: error }); }",
    // Swallowed or empty handlers belong to other rules.
    "try { run(); } catch (error) { return null; }",
    "try { run(); } catch (error) {}",
    "try { run(); } catch { recover(); }",
    "try { run(); } catch ({ message }) { report(message); }",
  ],
  invalid: [
    {
      code: "try { run(); } catch (error) { logger.error('run failed', error); return null; }",
      errors: [{ messageId: "broad", line: 1, column: 16 }],
    },
    {
      code: "try { run(); } catch (error) { if (error.status === 404) return null; report(error); }",
      errors: [{ messageId: "broad" }],
    },
    {
      code: "try { run(); } catch (error) { if (other instanceof Error) report(error); }",
      errors: [{ messageId: "broad" }],
    },
    {
      code: "try { run(); } catch (error) { if (isRetryable(other)) report(error); }",
      errors: [{ messageId: "broad" }],
    },
    {
      code: "try { run(); } catch (error) { if (error[code] === 1) report(error); switch (x) {} }",
      errors: [{ messageId: "broad" }],
    },
    {
      code: "try { run(); } catch (error) { if (check(error)) report(error); }",
      errors: [{ messageId: "broad" }],
    },
  ],
});
