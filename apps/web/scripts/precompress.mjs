import { brotliCompress, constants, gzip } from 'node:zlib';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { promisify } from 'node:util';

const brotli = promisify(brotliCompress);
const gz = promisify(gzip);

/** Chỉ nén tệp văn bản; ảnh WebP và phông WOFF2 đã nén sẵn. */
export const COMPRESSIBLE = new Set(['.js', '.css', '.html', '.svg', '.json', '.txt', '.map']);
const MIN_BYTES = 256;

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

/**
 * Nén sẵn Brotli (.br) và gzip (.gz) cạnh từng tệp văn bản trong `dir` (TK-24).
 * Chỉ giữ bản nén khi nhỏ hơn bản gốc. Trả về số liệu để báo trong log build.
 */
export async function precompress(dir) {
  const report = [];
  for await (const file of walk(dir)) {
    const name = file.pathname;
    if (!COMPRESSIBLE.has(extname(name))) continue;
    const source = await readFile(file);
    if (source.length < MIN_BYTES) continue;
    const [br, gzipped] = await Promise.all([
      brotli(source, {
        params: {
          [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
          [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
          [constants.BROTLI_PARAM_SIZE_HINT]: source.length,
        },
      }),
      gz(source, { level: 9 }),
    ]);
    if (br.length < source.length) await writeFile(`${name}.br`, br);
    if (gzipped.length < source.length) await writeFile(`${name}.gz`, gzipped);
    report.push({ file: name, raw: source.length, br: br.length, gzip: gzipped.length });
  }
  return report;
}
