// expect: error-visibility/no-empty-catch
// The parse error disappears: the order silently keeps its old settings.
export function readSettings(raw: string): Record<string, unknown> {
  let settings: Record<string, unknown> = {};
  try {
    settings = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    // ignore
  }
  return settings;
}
