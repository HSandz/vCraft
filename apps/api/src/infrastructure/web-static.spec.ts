import express from 'express';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { acceptedEncodings, cacheControlFor, webStatic } from './web-static.js';

const script = `console.log("${'vBloom '.repeat(400)}");`;
const page = '<!doctype html><title>vBloom</title>' + '<p>Tây Tựu</p>'.repeat(200);

describe('Phục vụ bản build web (TK-24)', () => {
  let parent: string;
  let root: string;
  let server: Server;
  let base: string;

  beforeAll(async () => {
    // Thư mục build nằm dưới một thư mục ẩn (như worktree `.claude/`): tệp không có bản nén vẫn phải được phục vụ.
    parent = mkdtempSync(join(tmpdir(), 'vbloom-web-'));
    root = join(parent, '.hidden', 'web');
    mkdirSync(join(root, 'assets'), { recursive: true });
    writeFileSync(join(root, 'assets', 'app-abc123.js'), script);
    writeFileSync(join(root, 'assets', 'app-abc123.js.br'), brotliCompressSync(script));
    writeFileSync(join(root, 'assets', 'app-abc123.js.gz'), gzipSync(script));
    writeFileSync(join(root, 'assets', 'plain-def456.css'), 'body{margin:0}');
    for (const name of ['index.html', 'home.html']) {
      writeFileSync(join(root, name), page);
      writeFileSync(join(root, `${name}.br`), brotliCompressSync(page));
    }
    writeFileSync(
      join(root, 'known-routes.json'),
      JSON.stringify(['^/$', '^/hoa/?$', '^/hoa/[^/]+/?$', '^/lo/[^/]+/?$']),
    );
    const app = express();
    app.use(webStatic(root));
    app.use((_req, res) => res.status(404).json({ error: 'not-found' }));
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address();
    base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    rmSync(parent, { recursive: true, force: true });
  });

  const get = (path: string, encoding?: string) =>
    fetch(`${base}${path}`, { headers: encoding ? { 'accept-encoding': encoding } : {} });

  it('trả bản Brotli khi trình duyệt chấp nhận, kèm Vary và cache immutable', async () => {
    const response = await get('/assets/app-abc123.js', 'br, gzip');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-encoding')).toBe('br');
    expect(response.headers.get('content-type')).toContain('text/javascript');
    expect(response.headers.get('vary')).toContain('Accept-Encoding');
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(await response.text()).toBe(script);
  });

  it('rơi về gzip khi không nhận Brotli, và về tệp gốc khi không nhận nén', async () => {
    const gzip = await get('/assets/app-abc123.js', 'gzip');
    expect(gzip.headers.get('content-encoding')).toBe('gzip');
    expect(await gzip.text()).toBe(script);
    const identity = await get('/assets/app-abc123.js', 'identity');
    expect(identity.headers.get('content-encoding')).toBeNull();
    expect(identity.headers.get('vary')).toContain('Accept-Encoding');
    expect(await identity.text()).toBe(script);
  });

  it('không dùng bản nén bị từ chối bằng q=0', async () => {
    const response = await get('/assets/app-abc123.js', 'br;q=0, gzip');
    expect(response.headers.get('content-encoding')).toBe('gzip');
  });

  it('URL không thuộc route nào vẫn nhận trang ứng dụng nhưng với mã 404', async () => {
    const known = await get('/hoa/cuc-vang');
    expect(known.status).toBe(200);
    const unknown = await get('/duong-dan-la');
    expect(unknown.status).toBe(404);
    expect(unknown.headers.get('content-type')).toContain('text/html');
    expect(await unknown.text()).toBe(page);
  });

  it('index.html và home.html luôn phải kiểm tra lại, không cache dài', async () => {
    for (const path of ['/', '/hoa', '/lo/TT-2610-0001', '/index.html']) {
      const response = await get(path, 'br');
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('no-cache');
      expect(response.headers.get('content-type')).toContain('text/html');
      expect(response.headers.get('content-encoding')).toBe('br');
      expect(await response.text()).toBe(page);
    }
  });

  it('tệp không có bản nén vẫn có cache immutable; tệp thiếu trong /assets/ là 404, API do Nest xử lý', async () => {
    const css = await get('/assets/plain-def456.css', 'br');
    expect(css.headers.get('content-encoding')).toBeNull();
    expect(css.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect((await get('/assets/missing-000000.js')).status).toBe(404);
    expect((await get('/api/anything')).status).toBe(404);
  });

  it('không đọc được tệp ngoài thư mục build', async () => {
    const response = await fetch(`${base}/assets/..%2f..%2fetc%2fpasswd`, {
      headers: { 'accept-encoding': 'br' },
    });
    expect(response.status).toBe(404);
  });

  it('phân tích Accept-Encoding và chọn Cache-Control theo đường dẫn', () => {
    expect(acceptedEncodings('gzip, deflate, br')).toEqual(['br', 'gzip']);
    expect(acceptedEncodings('*')).toEqual(['br', 'gzip']);
    expect(acceptedEncodings('br;q=0')).toEqual([]);
    expect(acceptedEncodings(undefined)).toEqual([]);
    expect(cacheControlFor('/assets/x-1.js')).toContain('immutable');
    expect(cacheControlFor('/index.html')).toBe('no-cache');
    expect(cacheControlFor('/fonts-license.txt')).toBe('public, max-age=3600');
  });
});
