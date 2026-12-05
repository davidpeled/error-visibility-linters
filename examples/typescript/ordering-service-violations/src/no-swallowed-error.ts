// expect: error-visibility/no-swallowed-error
declare function fetchOrder(id: string): Promise<{ id: string }>;

// A failed lookup and a missing order look the same to the caller, and nothing is logged.
export async function findOrder(id: string): Promise<{ id: string } | null> {
  try {
    return await fetchOrder(id);
  } catch (error) {
    return null;
  }
}

export function prefetch(id: string): void {
  fetchOrder(id).catch(() => undefined);
}
