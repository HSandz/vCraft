import type { EntityManager } from 'typeorm';

/** Một QueryRunner giữ một kết nối. Chỉ chạy song song khi có thể mượn các kết nối độc lập. */
export async function readQueries<T extends unknown[]>(
  manager: EntityManager | undefined,
  ...reads: { [K in keyof T]: () => T[K] | Promise<T[K]> }
): Promise<T> {
  if (!manager?.queryRunner) return Promise.all(reads.map((read) => read())) as Promise<T>;
  const results: unknown[] = [];
  for (const read of reads) results.push(await read());
  return results as T;
}
