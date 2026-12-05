import { logErrorObject } from "../../src/rules/log-error-object.js";
import { createRuleTester } from "../setup-rule-tester.js";

const ruleTester = createRuleTester();

ruleTester.run("log-error-object", logErrorObject, {
  valid: [
    "try { run(); } catch (error) { logger.error('run failed', error); }",
    "try { run(); } catch (error) { logger.error({ err: error }, 'run failed'); }",
    "try { run(); } catch (error) { logger.error({ error }, 'run failed'); }",
    "try { run(); } catch (error) { this.logger.warn('run failed', [error, error.message]); }",
    "try { run(); } catch (error) { this.#log.error(`run failed: ${error.message}`, error); }",
    "try { run(); } catch (error) { logger.error('run failed'); throw error; }",
    "try { run(); } catch (error) { metrics.error(error.message); }",
    "try { run(); } catch (error) { logger.child(error.message); }",
    "try { run(); } catch (error) { getLogger().error(error.message); }",
    "try { run(); } catch (error) { logger[level](error.message); }",
    "try { run(); } catch ({ message }) { logger.error(message); }",
    "try { run(); } catch { logger.error('run failed'); }",
    "try { run(); } catch (error) { report(error); }",
    "promise.catch((error) => logger.error('load failed', error));",
    {
      code: "try { run(); } catch (error) { audit.record(error); }",
      settings: { errorVisibility: { loggers: ["audit"], logMethods: ["record"] } },
    },
  ],
  invalid: [
    {
      code: "try { run(); } catch (error) { logger.error(error.message); }",
      errors: [{ messageId: "textOnly", data: { name: "error" }, column: 32 }],
    },
    {
      code: "try { run(); } catch (e) { logger.error(`run failed: ${e}`); }",
      errors: [{ messageId: "textOnly", data: { name: "e" } }],
    },
    {
      code: "try { run(); } catch (e) { this._logger.warn('x ' + String(e)); }",
      errors: [{ messageId: "textOnly" }],
    },
    {
      code: "try { run(); } catch (e) { ctx.log.info({ reason: e.message }); }",
      errors: [{ messageId: "textOnly" }],
    },
    {
      code: "try { run(); } catch (e) { Logger.error([e.stack]); }",
      errors: [{ messageId: "textOnly" }],
    },
    {
      code: "try { run(); } catch (e) { setTimeout(() => logger.error(e.toString())); }",
      errors: [{ messageId: "textOnly" }],
    },
    { code: "promise.catch((e) => logger.error(e.message));", errors: [{ messageId: "textOnly" }] },
    {
      code: "try { run(); } catch (e) { audit.record(e.message); }",
      settings: { errorVisibility: { loggers: ["audit"], logMethods: ["record"] } },
      errors: [{ messageId: "textOnly" }],
    },
  ],
});
