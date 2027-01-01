import credits from './image-credits.json';
import generated from './generated-credits.json';
import { Disclosure } from '../../components/disclosure';
import logoLicense from '../../assets/fonts/Logo-OFL.txt?url';
import phuduLicense from '../../assets/fonts/Phudu-OFL.txt?url';
import { FactList } from '../../components/fact-list';
import { PageIntro } from './components';
import styles from './catalog.module.css';
export function CreditsPage() {
  return (
    <div className={styles.credits}>
      <title>Nguồn ảnh và giấy phép · vBloom</title>
      <PageIntro title="Nguồn ảnh & giấy phép">
        vBloom sử dụng ảnh tạo bằng AI Sunburst và ảnh có giấy phép từ Wikimedia Commons.
      </PageIntro>
      <FactList
        className={styles.creditFacts}
        min="13rem"
        items={[
          { label: 'Số ảnh', value: `${generated.length} ảnh tạo bằng AI` },
          { label: 'Mô hình', value: 'GPT Image 2.6 Sunburst, qua 9Router' },
          {
            label: 'Giấy phép',
            value: (
              <a
                href="https://creativecommons.org/publicdomain/zero/1.0/"
                target="_blank"
                rel="noreferrer"
              >
                CC0 1.0
              </a>
            ),
            hint: 'Các quyền nhóm có thể cấp',
          },
          {
            label: 'Phạm vi',
            value:
              'Ảnh giống hoa, cây giống, bó hoa, vườn, đôi tay, công đoạn và ảnh nhận diện tĩnh',
          },
        ]}
      />
      <p className={styles.creditCaveat}>
        Nhóm không khẳng định quyền độc quyền, nguồn gốc thực tế hay giá trị chứng nhận cho các ảnh
        này.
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
                  {image.title.replace(/ minh họa$/iu, '')} — {image.width} × {image.height} px
                  <br />
                  <small>Mã ảnh: {image.id}</small>
                </li>
              ))}
            </ul>
          </Disclosure>
        );
      })}
      <h2>Ảnh Wikimedia Commons</h2>
      <FactList
        className={styles.creditFacts}
        min="12rem"
        items={[
          { label: 'Số ảnh', value: `${credits.length} ảnh Wikimedia gốc` },
          { label: 'Xử lý', value: 'Xoay theo hướng chụp, bỏ metadata, đổi sang WebP' },
          { label: 'Kích thước', value: 'Thu nhỏ tối đa 480 px hoặc 1.600 px' },
          { label: 'Giấy phép', value: 'Bản chỉnh sửa giữ giấy phép của ảnh gốc' },
        ]}
      />
      <Disclosure summary={`Danh sách ${credits.length} ảnh Wikimedia và giấy phép`}>
        <ol className={styles.creditList}>
          {credits.map((c) => {
            const author = c.author.replace(/\s+/g, ' ').trim();
            return (
              <li key={c.id}>
                <a href={c.page} target="_blank" rel="noreferrer">
                  {c.title}
                </a>
                <span className={styles.creditTags}>
                  <span className={styles.creditTag} title={author}>
                    {author.length > 80 ? `${author.slice(0, 79)}…` : author}
                  </span>
                  <a
                    className={styles.creditTag}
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
                </span>
              </li>
            );
          })}
        </ol>
      </Disclosure>
      <h2>Phông chữ và biểu trưng</h2>
      <FactList
        layout="rows"
        className={styles.creditRows}
        items={[
          {
            label: 'Momo Trust Sans',
            value: (
              <>
                The MoMo Trust Sans Project Authors, tự host,{' '}
                <a href="/fonts-license.txt">SIL OFL 1.1</a>
              </>
            ),
          },
          {
            label: 'Phudu',
            value: (
              <>
                The Phudu Project Authors, tự host, <a href={phuduLicense}>SIL OFL 1.1</a>
              </>
            ),
          },
          {
            label: 'Chữ trong logo',
            value: (
              <>
                Fraunces và Be Vietnam Pro, chỉ giữ các chữ trong logo,{' '}
                <a href={logoLicense}>SIL OFL 1.1</a>
              </>
            ),
          },
          {
            label: 'Biểu trưng Starlit Bloom',
            value: 'vBloom, vẽ lại bằng SVG từ bản phác thảo do AI tạo',
          },
          { label: 'Tem lô', value: 'Nhóm tự vẽ bằng SVG' },
        ]}
      />
    </div>
  );
}
