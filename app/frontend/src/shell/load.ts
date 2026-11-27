// A call whose failure should not take the whole page down: the fallback plus the error text to show next to it.
export async function settled<T>(call: Promise<T>, fallback: T): Promise<{ value: T; error: string | null }> {
  try {
    return { value: await call, error: null };
  } catch (e) {
    return { value: fallback, error: e instanceof Error ? e.message : String(e) };
  }
}
