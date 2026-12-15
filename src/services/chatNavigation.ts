/** Owns pending chat selections, separate from conversation persistence. */
export function createChatNavigation<T>() {
  let generation = 0;
  return {
    invalidate() { generation++; },
    async open(load: () => Promise<T>, apply: (value: T) => string | null, failed: (error: unknown) => string): Promise<string | null | undefined> {
      const selected = ++generation;
      try {
        const value = await load();
        return selected === generation ? apply(value) : undefined;
      } catch (error) {
        return selected === generation ? failed(error) : undefined;
      }
    }
  };
}
