import credits from './image-credits.json';
import generated from './generated-credits.json';
import { PageIntro } from './components';
import styles from './catalog.module.css';
export function CreditsPage() {
  return (
    <div className={styles.credits}>
      <PageIntro title="Nguồn ảnh & giấy phép">
        Dữ liệu demo dùng ảnh minh họa AI Sunburst và ảnh có giấy phép từ Wikimedia Commons; không
        phải bằng chứng ảnh chụp tại Tây Tựu hay hồ sơ canh tác thật.
      </PageIntro>
      <p>
        {generated.length} ảnh minh họa mới được tạo bằng model GPT Image 2.6 Sunburst qua 9Router,
        gồm các giống hoa, chậu, cây giống, bó hoa, vườn và công đoạn chăm sóc. Nhóm dành các quyền
        mà mình có thể cấp theo{' '}
        <a
          href="https://creativecommons.org/publicdomain/zero/1.0/"
          target="_blank"
          rel="noreferrer"
        >
          CC0 1.0
        </a>
        ; không khẳng định quyền độc quyền, nguồn gốc thực tế hoặc giá trị chứng nhận.
      </p>
      <details>
        <summary>Xem danh sách {generated.length} ảnh AI và kích thước</summary>
        <ul>
          {generated.map((image) => (
            <li key={image.id}>
              {image.title} — {image.width} × {image.height} px
            </li>
          ))}
        </ul>
      </details>
      <p>
        29 ảnh Wikimedia gốc và giấy phép được giữ bên dưới. Ảnh được xoay theo hướng chụp, bỏ
        metadata, đổi sang WebP và thu nhỏ tối đa 480 px hoặc 1.600 px. Các bản chỉnh sửa giữ giấy
        phép tương ứng của ảnh gốc.
      </p>
      <p>
        Phông Be Vietnam Pro của The Be Vietnam Pro Project Authors, được phân phối theo{' '}
        <a href="/fonts-license.txt">SIL Open Font License 1.1</a>. Biểu trưng và họa tiết đèn do
        nhóm tự vẽ bằng SVG/CSS.
      </p>
      <h2>Ảnh Wikimedia Commons</h2>
      <ol>
        {credits.map((c) => (
          <li key={c.id}>
            <a href={c.page} target="_blank" rel="noreferrer">
              {c.title}
            </a>
            <br />
            {c.author}
            <br />
            <a
              href={
                c.licence.includes('4.0')
                  ? 'https://creativecommons.org/licenses/by-sa/4.0/'
                  : c.licence.includes('3.0')
                    ? 'https://creativecommons.org/licenses/by-sa/3.0/'
                    : c.page
              }
              target="_blank"
              rel="noreferrer"
            >
              {c.licence}
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}
