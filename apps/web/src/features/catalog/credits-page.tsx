import credits from './image-credits.json';
import { PageIntro } from './components';
import styles from './catalog.module.css';
export function CreditsPage() {
  return (
    <div className={styles.credits}>
      <PageIntro title="Nguồn ảnh & giấy phép">
        Ảnh minh họa trong dữ liệu demo đến từ Wikimedia Commons; không phải bằng chứng ảnh chụp tại
        Tây Tựu.
      </PageIntro>
      <p>
        29 ảnh gốc được dùng lại cho các sản phẩm, vườn và mốc nhật ký demo. Ảnh được xoay theo
        hướng chụp, bỏ metadata, đổi sang WebP và thu nhỏ tối đa 480 px hoặc 1.600 px. Các bản chỉnh
        sửa giữ giấy phép tương ứng của ảnh gốc.
      </p>
      <p>
        Phông Be Vietnam Pro của The Be Vietnam Pro Project Authors, được phân phối theo{' '}
        <a href="/fonts-license.txt">SIL Open Font License 1.1</a>. Biểu trưng và họa tiết đèn do
        nhóm tự vẽ bằng SVG/CSS.
      </p>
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
