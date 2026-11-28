import { test } from './fixtures';
import { expect } from '@playwright/test';

// TK-24: máy chủ production phải nén sẵn và cache đúng loại tệp. Chỉ chạy một lần (dự án chromium).
test.describe('Phân phối bản build', () => {
  test.beforeEach(() => {
    test.skip(test.info().project.name !== 'chromium', 'Không phụ thuộc khổ màn hình.');
  });

  async function entryScript(request: import('@playwright/test').APIRequestContext) {
    const html = await (await request.get('/hoa')).text();
    const match = /src="(\/assets\/[^"]+\.js)"/.exec(html);
    expect(match, 'index.html phải nạp một gói JS có hash').not.toBeNull();
    return match![1]!;
  }

  test('gói JS có hash trả Brotli, Vary và cache immutable', async ({ request }) => {
    const path = await entryScript(request);
    const response = await request.get(path, { headers: { 'accept-encoding': 'br, gzip' } });
    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers['content-encoding']).toBe('br');
    expect(headers['content-type']).toContain('text/javascript');
    expect(headers['vary']).toContain('Accept-Encoding');
    expect(headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  test('chỉ nhận gzip thì trả gzip; không nhận nén thì trả tệp gốc lớn hơn', async ({
    request,
  }) => {
    const path = await entryScript(request);
    const gzip = await request.get(path, { headers: { 'accept-encoding': 'gzip' } });
    expect(gzip.headers()['content-encoding']).toBe('gzip');
    const raw = await request.get(path, { headers: { 'accept-encoding': 'identity' } });
    expect(raw.headers()['content-encoding']).toBeUndefined();
    // Playwright giải nén thân phản hồi nên so kích thước truyền thật qua Content-Length.
    expect(Number(raw.headers()['content-length'])).toBeGreaterThan(
      Number(gzip.headers()['content-length']) * 2,
    );
  });

  test('trang HTML không cache dài và vẫn nén', async ({ request }) => {
    for (const path of ['/', '/hoa', '/tin-tuc']) {
      const response = await request.get(path, { headers: { 'accept-encoding': 'br' } });
      expect(response.headers()['cache-control']).toBe('no-cache');
      expect(response.headers()['content-encoding']).toBe('br');
      expect(response.headers()['content-type']).toContain('text/html');
    }
  });

  test('API không bị nén sẵn hay cache immutable', async ({ request }) => {
    const response = await request.get('/api/health', { headers: { 'accept-encoding': 'br' } });
    expect(response.headers()['cache-control'] ?? '').not.toContain('immutable');
  });
});
