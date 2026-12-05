/** A structured logger: one JSON line per entry, with the error serialized with its stack and cause chain. */
export interface Logger {
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, error?: unknown, fields?: Record<string, unknown>): void;
  error(message: string, error?: unknown, fields?: Record<string, unknown>): void;
}

function serialize(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  return {
    name: error.name,
    message: error.message,
    stack: error.stack,
    ...("code" in error ? { code: error.code } : {}),
    ...(error.cause === undefined ? {} : { cause: serialize(error.cause) }),
  };
}

export function createLogger(write: (line: string) => void): Logger {
  const entry = (
    level: string,
    message: string,
    error: unknown,
    fields: Record<string, unknown> = {},
  ): void =>
    write(
      JSON.stringify({
        time: new Date().toISOString(),
        level,
        message,
        ...fields,
        ...(error === undefined ? {} : { error: serialize(error) }),
      }),
    );
  return {
    info: (message, fields) => entry("info", message, undefined, fields),
    warn: (message, error, fields) => entry("warn", message, error, fields),
    error: (message, error, fields) => entry("error", message, error, fields),
  };
}
