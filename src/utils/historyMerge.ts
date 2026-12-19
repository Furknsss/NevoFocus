/** Cached data never wins over the server's tombstone, even after a reconnect. */
export function mergeHistory<T extends { id: string }>(
  local: readonly T[], cloud: readonly T[], deleted: ReadonlySet<string>, time: (record: T) => number,
): T[] {
  const result = new Map<string, T>();
  for (const source of [local, cloud]) for (const record of source) {
    if (record?.id && !deleted.has(record.id)) result.set(record.id, record);
  }
  return [...result.values()].sort((a, b) => time(b) - time(a));
}
