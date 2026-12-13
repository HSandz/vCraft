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

it.each(['/api/quotation-requests/abc/send', '/api/retail-orders/abc/reissue'])(
  'gửi UUID v4 và giữ cùng khóa khi thử lại sau lỗi vận chuyển %s',
  async (path) => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Network error'))
      .mockResolvedValueOnce(new Response('{"sent":true}'))
      .mockResolvedValueOnce(new Response('{"sent":true}'));
    vi.stubGlobal('fetch', fetchMock);

    const options = { method: 'POST' };
    await expect(apiFetch(path, options)).rejects.toThrow('Network error');
    await apiFetch(path, options);
    await apiFetch(path, options);
    const keys = fetchMock.mock.calls.map(([, request]) =>
      new Headers(request.headers).get('Idempotency-Key'),
    );
    expect(keys[0]).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  },
);

it('hiển thị tiêu đề cũ trong đánh giá, giữ nguyên liên hệ, mã QR và lời người dùng', async () => {
  const label = 'Demo mở rộng: hoa cúc cho hội nghị 1';
  const original = {
    contextLabel: 'Đơn sỉ · ' + label,
    organization: 'Sự kiện Bốn Mùa (demo)',
    comment: label,
    email: 'member@demo.vbloom.example',
    code: 'TT-DEMO-VUON-0001',
    note: 'Hẹn xem demo tại vườn',
  };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ items: [original] })));
  await expect(apiFetch('/api/reviews')).resolves.toEqual({
    items: [
      {
        ...original,
        contextLabel: 'Đơn sỉ · Hoa cúc cho hội nghị 1',
        organization: 'Sự kiện Bốn Mùa',
      },
    ],
  });
});
