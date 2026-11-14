import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch } from './api';

afterEach(() => vi.unstubAllGlobals());

describe('Lớp gọi API', () => {
  it('gửi JSON và header tùy biến cho lệnh ghi', async () => {
    const mockFetch = vi.fn().mockResolvedValue(new Response('{"id":1}'));
    vi.stubGlobal('fetch', mockFetch);
    expect(await apiFetch('/api/example', { method: 'POST', body: '{}' })).toEqual({ id: 1 });
    const request = mockFetch.mock.calls[0][1] as RequestInit;
    expect(new Headers(request.headers).get('X-vCraft-Request')).toBe('1');
    expect(request.credentials).toBe('same-origin');
  });

  it('giữ lỗi theo trường từ backend', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 'VALIDATION_ERROR',
            message: 'Dữ liệu chưa đúng.',
            fields: { email: ['Email sai.'] },
          }),
          { status: 422 },
        ),
      ),
    );
    await expect(apiFetch('/api/example')).rejects.toMatchObject({
      status: 422,
      details: { fields: { email: ['Email sai.'] } },
    });
  });

  it('báo lỗi dễ hiểu khi proxy trả HTML và chấp nhận phản hồi 204', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response('<html>Error</html>', { status: 502 }))
        .mockResolvedValueOnce(new Response(null, { status: 204 })),
    );
    await expect(apiFetch('/api/example')).rejects.toBeInstanceOf(ApiError);
    await expect(apiFetch('/api/example')).resolves.toBeUndefined();
  });
});
