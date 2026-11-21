import { describe, expect, it } from 'vitest';
import { escapeHtml, formatVietnamClock, renderEmail } from './mail-templates.js';

describe('mail-templates (B.1, B.2)', () => {
  it('escapeHtml mã hóa các ký tự HTML đặc biệt', () => {
    expect(escapeHtml(`<script>alert("x" & 'y')</script>`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;',
    );
  });

  it('formatVietnamClock hiển thị giờ phút và ngày theo Asia/Ho_Chi_Minh', () => {
    // 2026-11-21T07:35:00Z = 14:35 ngày 21/11/2026 tại Việt Nam (UTC+7)
    expect(formatVietnamClock(new Date('2026-11-21T07:35:00Z'))).toBe('14:35 ngày 21/11/2026');
    // 2026-11-20T17:05:00Z = 00:05 ngày 21/11/2026 tại Việt Nam (nửa đêm dùng 00 thay vì 24)
    expect(formatVietnamClock(new Date('2026-11-20T17:05:00Z'))).toBe('00:05 ngày 21/11/2026');
  });

  it('renderEmail thoát HTML tên người nhận và giữ liên kết ở cả nút bấm, liên kết dự phòng và bản văn bản', () => {
    const url = 'https://vbloom.shop/dat-lai-mat-khau?token=abc123&next=/tai-khoan';
    const rendered = renderEmail({
      preheader: 'Liên kết có hiệu lực trong 30 phút',
      heading: 'Đặt lại mật khẩu vBloom',
      paragraphs: [
        'Xin chào <img src=x onerror="alert(1)"> & Vườn "Đêm",',
        'Liên kết có hiệu lực trong 30 phút (hết hạn lúc 14:35 ngày 21/11/2026).',
      ],
      action: { label: 'Đặt lại mật khẩu', url },
      footnote: 'Bạn nhận thư này vì có yêu cầu đặt lại mật khẩu cho tài khoản vBloom.',
    });

    expect(rendered.html).toContain('width="600"');
    expect(rendered.html).toContain('<meta name="color-scheme" content="light dark">');
    expect(rendered.html).toContain('vBloom');
    expect(rendered.html).toContain('#221A38');
    expect(rendered.html).toContain('#39285A');
    expect(rendered.html).toContain('#F1CA78');
    expect(rendered.html).toContain('Georgia');
    expect(rendered.html).toContain('Ban quản lý làng hoa Tây Tựu · vbloom.shop');

    expect(rendered.html).not.toContain('<img src=x');
    expect(rendered.html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');

    const escapedUrl = escapeHtml(url);
    // Xuất hiện ít nhất 3 lần trong HTML: href của nút, href và text của liên kết dự phòng
    const occurrences = rendered.html.split(escapedUrl).length - 1;
    expect(occurrences).toBeGreaterThanOrEqual(3);

    expect(rendered.text).toContain(url);
    expect(rendered.text).toContain('Ban quản lý làng hoa Tây Tựu · vbloom.shop');
    expect(rendered.text).toContain('30 phút');
  });
});
