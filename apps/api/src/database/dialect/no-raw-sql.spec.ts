import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Rào chắn chống tái nhiễm SQL riêng của PostgreSQL (KT-12, NT-TEC-05-3, tiêu chí G09).
 *
 * Quy ước: SQL thô chỉ nằm ở `database/migrations/`, `database/seed/` và `database/dialect/`. Mọi service còn lại dùng
 * repository/QueryBuilder; điểm đặc thù hệ quản trị (khóa tư vấn, tìm không dấu, LISTEN/NOTIFY, mã lỗi trùng khóa) đi
 * qua `DatabaseDialect`/`ChangeFeed`. Bài kiểm tra đọc mã nguồn nên chạy cả trong CI (`npm test`).
 */

// Chạy từ `apps/api/dist/database/dialect/` sau khi biên dịch; mã nguồn nằm ở `apps/api/src/`.
const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../../../src');
const ALLOWED_DIRS = ['database/migrations', 'database/seed', 'database/dialect'].map((dir) =>
  dir.split('/').join(sep),
);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

const guarded = sourceFiles(SRC).filter((file) => {
  const rel = relative(SRC, file);
  return !ALLOWED_DIRS.some((dir) => rel === dir || rel.startsWith(dir + sep));
});

function offenders(pattern: RegExp): string[] {
  return guarded.flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, index) =>
        pattern.test(line) ? [`${relative(SRC, file)}:${index + 1}: ${line.trim()}`] : [],
      ),
  );
}

describe('SQL thô và chi tiết riêng của PostgreSQL ở ngoài lớp dialect', () => {
  it('quét được mã nguồn service (không quét rỗng)', () => {
    expect(guarded.length).toBeGreaterThan(100);
  });

  it('không gọi SQL thô `.query(` / `.query<` trong service', () => {
    expect(offenders(/\.query\s*[(<]/)).toEqual([]);
  });

  it.each([
    ['vbloom_search', /vbloom_search/],
    ['pg_advisory', /pg_advisory/],
    ['LISTEN', /\bLISTEN\s/],
    ['pg_notify', /pg_notify/],
    ['mã lỗi trùng khóa 23505', /23505/],
    ['RETURNING của QueryBuilder (`.returning(`)', /\.returning\s*\(/],
  ])('không dùng %s ngoài dialect/migrations/seed', (_name, pattern) => {
    expect(offenders(pattern)).toEqual([]);
  });
});
