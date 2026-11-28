export function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const id = key(item);
    const values = groups.get(id);
    if (values) values.push(item);
    else groups.set(id, [item]);
  }
  return groups;
}

export const codAllowed = (amount: bigint, farms: boolean[]) =>
  amount <= 2_000_000n && farms.length > 0 && farms.every(Boolean);
