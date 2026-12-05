// expect: error-visibility/no-generic-error
// Callers, logs and alerts can only tell this error apart by parsing its message.
export function assertQuantity(quantity: number): void {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error(`quantity must be a positive integer, got ${quantity}`);
  }
}
