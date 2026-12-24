/**
 * Chạy `task` cho từng bản ghi của một lượt quét nền. Bản ghi lỗi không được chặn các bản ghi phía sau
 * (nếu không, một dòng hỏng sẽ làm kẹt cả hàng đợi ở mọi lượt quét kế tiếp). Lỗi được gom lại và ném ở
 * cuối để `BackgroundJobs` ghi nhật ký và đếm lỗi như trước.
 */
export async function sweepEach<T>(
  items: Iterable<T>,
  task: (item: T) => Promise<unknown>,
): Promise<void> {
  const failures: unknown[] = [];
  for (const item of items) {
    try {
      await task(item);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(failures, `${failures.length} bản ghi lỗi trong lượt quét nền.`);
  }
}
