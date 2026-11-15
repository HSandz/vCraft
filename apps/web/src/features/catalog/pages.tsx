import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';
import { useState } from 'react';
import {
  ActionLink,
  Empty,
  ErrorState,
  Loading,
  Pagination,
  Photo,
  VisitBadge,
} from '../../components/ui';
import { date, money, unitName } from '../../lib/format';
import { getProducts, getProduct, type ProductDetail } from './api';
import { CatalogFilters, PageIntro, ProductCard, useFilters } from './components';
import { BatchJournal } from '../traceability/pages';
import styles from './catalog.module.css';

export function CatalogPage() {
  const { params, page, update, setParams } = useFilters();
  const query = useQuery({
    queryKey: ['products', params.toString()],
    queryFn: ({ signal }) => getProducts(params, signal),
  });
  return (
    <>
      <PageIntro title="Những sắc hoa Tây Tựu">
        Tìm hoa theo mùa, theo người trồng. Mỗi sản phẩm dẫn bạn đến câu chuyện của một lứa hoa.
      </PageIntro>
      <CatalogFilters />
      {query.isPending ? (
        <Loading label="Đang tìm hoa…" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : (
        <>
          <p className={styles.count} role="status">
            {query.data.total.toLocaleString('vi-VN')} sản phẩm hoa · Trang {page}
          </p>
          {query.data.items.length ? (
            <div className={styles.grid}>
              {query.data.items.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          ) : (
            <Empty title="Chưa tìm thấy hoa phù hợp">
              Thử tên hoa khác hoặc <button onClick={() => setParams({})}>xóa bộ lọc</button> để xem
              tất cả.
            </Empty>
          )}
          <Pagination
            total={query.data.total}
            size={24}
            page={page}
            onPage={(p) => update('trang', String(p))}
          />
        </>
      )}
    </>
  );
}
export function ProductPage() {
  const { slug = '' } = useParams();
  const query = useQuery({
    queryKey: ['product', slug],
    queryFn: ({ signal }) => getProduct(slug, signal),
  });
  if (query.isPending) return <Loading label="Đang mở sản phẩm hoa…" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()} />;
  return <ProductContent key={query.data.id} product={query.data} />;
}
function ProductContent({ product: p }: { product: ProductDetail }) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const [params, setParams] = useSearchParams();
  const requested = params.get('lo');
  const batchCode = p.batches.find((b) => b.code === requested)?.code ?? p.batches[0]?.code;
  const quoteParams = new URLSearchParams({ 'san-pham': p.id, 'nha-vuon': p.artisan.slug });
  return (
    <>
      <nav className={styles.breadcrumbs} aria-label="Đường dẫn">
        <Link to="/hoa">Danh mục hoa</Link>
        <span>/</span>
        <span>{p.category?.name}</span>
      </nav>
      <section className={styles.detail}>
        <div>
          <div className={styles.mainPhoto}>
            <Photo
              key={p.images[photoIndex]?.id}
              media={p.images[photoIndex]}
              alt={p.name}
              large
              eager
            />
          </div>
          {p.images.length > 1 && (
            <div className={styles.thumbnails} aria-label="Ảnh sản phẩm">
              {p.images.map((image, i) => (
                <button
                  key={image.id}
                  aria-pressed={i === photoIndex}
                  aria-label={`Xem ảnh ${i + 1}`}
                  onClick={() => setPhotoIndex(i)}
                >
                  <Photo media={image} alt={`Ảnh ${i + 1} của ${p.name}`} />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className={styles.detailInfo}>
          <Link to={`/nha-vuon/${p.artisan.slug}`}>{p.artisan.name}</Link>
          <h1>{p.name}</h1>
          <p>{p.description}</p>
          <p className={styles.price}>
            {money(p.referencePrice)}
            <small> / {unitName[p.unit]} · giá tham khảo</small>
          </p>
          <small className={styles.muted}>Giá cập nhật {date(p.priceUpdatedAt)}</small>
          <dl>
            <dt>Quy cách</dt>
            <dd>
              {p.bundleSize ? `${p.bundleSize} cành / bó. ` : ''}
              {p.specNote || 'Liên hệ nhà vườn khi yêu cầu báo giá.'}
            </dd>
            <dt>Đặt sỉ tối thiểu</dt>
            <dd>
              {p.minWholesaleQty
                ? `${p.minWholesaleQty.toLocaleString('vi-VN')} ${unitName[p.unit]}`
                : 'Trao đổi qua yêu cầu báo giá'}
            </dd>
            <dt>Tháng có hoa</dt>
            <dd>{p.seasonMonths.length ? p.seasonMonths.join(', ') : 'Liên hệ nhà vườn'}</dd>
          </dl>
          {p.artisan.visit && <VisitBadge visit={p.artisan.visit} />}
          <div className={styles.actions}>
            <ActionLink to={`/yeu-cau-bao-gia/tao?${quoteParams}`}>Yêu cầu báo giá</ActionLink>
            <ActionLink to={`/nha-vuon/${p.artisan.slug}`} quiet>
              Gặp nhà vườn
            </ActionLink>
          </div>
          <p className={styles.notice}>
            Giá thực tế được nhà vườn xác nhận trong chào giá theo số lượng và ngày giao bạn cần.
          </p>
        </div>
      </section>
      <section className={styles.batchSection}>
        <h2>Nhật ký lứa hoa</h2>
        {p.batches.length ? (
          <>
            <label htmlFor="batch">Chọn lô để xem đúng nhật ký</label>
            <select
              id="batch"
              value={batchCode}
              onChange={(e) => {
                const next = new URLSearchParams(params);
                next.set('lo', e.target.value);
                setParams(next);
              }}
            >
              {p.batches.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.name} · {b.code} · {b.status === 'closed' ? 'Đã đóng' : 'Đã công bố'}
                </option>
              ))}
            </select>
            <BatchJournal key={batchCode} code={batchCode!} />
          </>
        ) : (
          <Empty title="Chưa có lô công khai">Hãy quay lại khi nhà vườn công bố lứa hoa mới.</Empty>
        )}
      </section>
    </>
  );
}
