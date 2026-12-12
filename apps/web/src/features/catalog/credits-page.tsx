import credits from './image-credits.json';
import generated from './generated-credits.json';
import { Disclosure } from '../../components/disclosure';
import frauncesLicense from '../../assets/fonts/Fraunces-OFL.txt?url';
import { PageIntro } from './components';
import styles from './catalog.module.css';
export function CreditsPage() {
  return (
    <div className={styles.credits}>
      <title>Nguồn ảnh và giấy phép · vBloom</title>
      <PageIntro title="Nguồn ảnh & giấy phép">
        Dữ liệu demo dùng ảnh tạo bằng AI Sunburst và ảnh có giấy phép từ Wikimedia Commons; không
        phải bằng chứng ảnh chụp tại Tây Tựu hay hồ sơ canh tác thật.
      </PageIntro>
      <p>
        {generated.length} ảnh được tạo bằng model GPT Image 2.6 Sunburst qua 9Router, gồm ảnh giống
        hoa, cây giống, bó hoa, vườn, đôi tay, công đoạn và ảnh nhận diện tĩnh. Nhóm dành các quyền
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
      <h2>Bộ ảnh Sunburst</h2>
      {[
        [
          'Ảnh nhận diện và tĩnh vật',
          generated.filter((image) => image.role === 'brand' || image.role === 'still'),
        ],
        [
          'Ảnh dùng trong dữ liệu',
          generated.filter((image) => image.role !== 'brand' && image.role !== 'still'),
        ],
      ].map(([title, list]) => {
        const images = list as typeof generated;
        return (
          <Disclosure
            key={title as string}
            summary={
              <>
                {title as string}: {images.length} ảnh
              </>
            }
          >
            <ul>
              {images.map((image) => (
                <li key={image.id}>
                  {image.title} — {image.width} × {image.height} px
                  <br />
                  <small>Mã ảnh: {image.id}</small>
                </li>
              ))}
            </ul>
          </Disclosure>
        );
      })}
      <h2>Ảnh Wikimedia Commons</h2>
      <p>
        29 ảnh Wikimedia gốc và giấy phép được giữ bên dưới. Ảnh được xoay theo hướng chụp, bỏ
        metadata, đổi sang WebP và thu nhỏ tối đa 480 px hoặc 1.600 px. Các bản chỉnh sửa giữ giấy
        phép tương ứng của ảnh gốc.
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
      <h2>Phông chữ và biểu trưng</h2>
      <p>
        Phông Be Vietnam Pro của The Be Vietnam Pro Project Authors, được phân phối theo{' '}
        <a href="/fonts-license.txt">SIL Open Font License 1.1</a>. Fraunces của Undercase Type, tự
        host theo <a href={frauncesLicense}>SIL OFL 1.1</a>. Biểu trưng Starlit Bloom của vBloom
        được vẽ lại bằng SVG từ bản phác thảo do AI tạo. Tem lô do nhóm tự vẽ bằng SVG.
      </p>
    </div>
  );
}
