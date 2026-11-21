export interface EmailTemplateInput {
  preheader: string;
  heading: string;
  paragraphs: string[];
  action: {
    label: string;
    url: string;
  };
  footnote: string;
}

export interface RenderedEmail {
  html: string;
  text: string;
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const VIETNAM_CLOCK_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hourCycle: 'h23',
});

/** Escape toàn bộ giá trị động trước khi đưa vào HTML hoặc thuộc tính thẻ. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char]);
}

/** Định dạng giờ:phút và ngày/tháng/năm theo múi giờ Asia/Ho_Chi_Minh. */
export function formatVietnamClock(date: Date): string {
  const parts = VIETNAM_CLOCK_FORMATTER.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '00';
  return `${get('hour')}:${get('minute')} ngày ${get('day')}/${get('month')}/${get('year')}`;
}

/** Dựng cặp HTML (bảng 600 px, CSS inline, chịu đảo màu) và plain-text hoàn chỉnh cho thư giao dịch. */
export function renderEmail(input: EmailTemplateInput): RenderedEmail {
  const preheader = escapeHtml(input.preheader);
  const heading = escapeHtml(input.heading);
  const actionLabel = escapeHtml(input.action.label);
  const actionUrl = escapeHtml(input.action.url);
  const footnote = escapeHtml(input.footnote);
  const paragraphsHtml = input.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;color:#251E31;">${escapeHtml(paragraph)}</p>`,
    )
    .join('\n                ');

  const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>${heading}</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F6F2;color:#251E31;-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:#F4F6F2;opacity:0;">${preheader}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;background-color:#F4F6F2;border-collapse:collapse;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:100%;max-width:600px;background-color:#FFFFFF;border:1px solid #DCE0D8;border-radius:10px;border-collapse:separate;overflow:hidden;">
          <tr>
            <td style="background-color:#221A38;padding:20px 28px;border-bottom:3px solid #F1CA78;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;">
                <tr>
                  <td style="font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:700;letter-spacing:-0.02em;color:#F1CA78;line-height:1.2;">vBloom</td>
                  <td align="right" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;color:#C9C3D6;line-height:1.3;">Làng hoa Tây Tựu</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 20px 28px;">
              <h1 style="margin:0 0 18px 0;font-family:Georgia,'Times New Roman',serif;font-size:26px;font-weight:600;line-height:1.28;color:#251E31;">${heading}</h1>
              ${paragraphsHtml}
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 20px 0;border-collapse:collapse;">
                <tr>
                  <td align="center" bgcolor="#39285A" style="border-radius:8px;background-color:#39285A;border:2px solid #F1CA78;">
                    <a href="${actionUrl}" style="display:inline-block;padding:13px 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;line-height:1.2;color:#F1CA78;text-decoration:none;border-radius:6px;">${actionLabel}</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 8px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:#625B6D;">Nếu nút trên không mở được, sao chép liên kết sau vào trình duyệt:</p>
              <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:#39285A;word-break:break-all;overflow-wrap:anywhere;">
                <a href="${actionUrl}" style="color:#39285A;text-decoration:underline;word-break:break-all;overflow-wrap:anywhere;">${actionUrl}</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 22px 28px;background-color:#F4F6F2;border-top:1px solid #DCE0D8;">
              <p style="margin:0 0 6px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:#625B6D;">${footnote}</p>
              <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;font-weight:600;line-height:1.5;color:#251E31;">Ban quản lý làng hoa Tây Tựu · vbloom.shop</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    input.heading,
    '',
    ...input.paragraphs,
    '',
    `${input.action.label}: ${input.action.url}`,
    '',
    '---',
    input.footnote,
    'Ban quản lý làng hoa Tây Tựu · vbloom.shop',
  ].join('\n');

  return { html, text };
}
