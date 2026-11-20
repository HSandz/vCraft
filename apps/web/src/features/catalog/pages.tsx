import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';
import { Fragment, useState, type KeyboardEvent } from 'react';
import { keepUnits } from '../../lib/text';
import { lotNameParts } from '../traceability/lot-name';
import { BrandImage, hasBrandImage } from '../../components/brand-image';
import { LotStamp, PriceTag } from '../../components/design';
import {
  ActionLink,
  Empty,
  ErrorState,
  Loading,
  Pagination,
  Photo,
  VisitBadge,
} from '../../components/ui';
import { unitName } from '../../lib/format';
import { getCategories, getProducts, getProduct, type ProductDetail } from './api';
import { CatalogFilters, PageIntro, ProductCard, useFilters } from './components';
import { BatchJournal } from '../traceability/pages';
import styles from './catalog.module.css';

export function CatalogPage() {
  const { params, page, update, setParams } = useFilters();
  const query = useQuery({
    queryKey: ['products', params.toString()],
    queryFn: ({ signal }) => getProducts(params, signal),
  });
  const categories = useQuery({ queryKey: ['categories'], queryFn: getCategories });
  const stills =
    categories.data?.filter((category) => hasBrandImage(`${category.slug}-still`)) ?? [];
  const filtered = ['tim', 'phan-loai', 'loai', 'nha-vuon', 'dang', 'sap-xep'].some((key) =>
    Boolean(params.get(key)),
  );
  return (
    <>
      <title>Danh mục hoa · vBloom</title>
      <PageIntro title="Những sắc hoa Tây Tựu">Xem hoa đang mùa và nhật ký từng lứa.</PageIntro>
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
              {query.data.items.map((p, index) => {
                const strip =
                  !filtered && (index + 1) % 12 === 0
                    ? stills[((page - 1) * 2 + Math.floor(index / 12)) % stills.length]
                    : undefined;
                return (
                  <Fragment key={p.id}>
                    <ProductCard product={p} seasonMonths={p.seasonMonths} priority={index === 0} />
                    {strip && (
                      <Link className={styles.still} to={`/hoa?phan-loai=${strip.slug}`}>
                        <BrandImage
                          name={`${strip.slug}-still`}
                          alt={`Tĩnh vật ${strip.name.toLocaleLowerCase('vi')}`}
                        />
                        <span>{strip.name}</span>
                      </Link>
                    )}
                  </Fragment>
                );
              })}
            </div>
          ) : (
            <Empty title="Chưa tìm thấy hoa phù hợp">
              Thử tên hoa khác hoặc chọn <button onClick={() => setParams({})}>Xóa bộ lọc</button>{' '}
              để xem tất cả.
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
  function selectBatch(code: string) {
    if (batchCode === code) return;
    const next = new URLSearchParams(params);
    next.set('lo', code);
    setParams(next, { preventScrollReset: true });
  }
  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const total = p.batches.length;
    const positions: Record<string, number> = {
      ArrowLeft: (index + total - 1) % total,
      ArrowRight: (index + 1) % total,
      Home: 0,
      End: total - 1,
    };
    const target = positions[event.key];
    if (target === undefined) return;
    event.preventDefault();
    event.currentTarget.parentElement?.querySelectorAll('button')[target]?.focus();
  }
  const quoteParams = new URLSearchParams({ 'san-pham': p.id, 'nha-vuon': p.artisan.slug });
  return (
    <>
      <title>{`${p.name} · vBloom`}</title>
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
          <h1>{keepUnits(p.name)}</h1>
          <p>{p.description}</p>
          <PriceTag price={p.referencePrice} unit={unitName[p.unit]} updatedAt={p.priceUpdatedAt} />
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
            <dd>
              {p.seasonMonths.length ? (
                <ul className={styles.months} aria-label="Lịch mùa hoa">
                  {Array.from({ length: 12 }, (_, i) => {
                    const month = i + 1;
                    const inSeason = p.seasonMonths.includes(month);
                    return (
                      <li
                        key={month}
                        className={inSeason ? styles.activeMonth : undefined}
                        aria-label={`Tháng ${month}${inSeason ? ', có hoa' : ''}`}
                      >
                        {month}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                'Liên hệ nhà vườn'
              )}
            </dd>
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
        <h2 id="batch-heading">Nhật ký lứa hoa</h2>
        {batchCode ? (
          <div className={p.batches.length === 1 ? styles.singleBatch : undefined}>
            <div className={styles.batchTabs} role="tablist" aria-labelledby="batch-heading">
              {p.batches.map((batch, index) => (
                <button
                  key={batch.code}
                  id={`tab-${batch.code}`}
                  type="button"
                  role="tab"
                  aria-selected={batch.code === batchCode}
                  aria-controls={`panel-${batch.code}`}
                  tabIndex={batch.code === batchCode ? 0 : -1}
                  onKeyDown={(event) => moveTab(event, index)}
                  onClick={() => selectBatch(batch.code)}
                >
                  <LotStamp code={batch.code} startDate={batch.startDate} />
                  <span>{lotNameParts(batch.name).cycle ?? keepUnits(batch.name)}</span>
                </button>
              ))}
            </div>
            {p.batches.map((batch) => (
              <div
                key={batch.code}
                id={`panel-${batch.code}`}
                role="tabpanel"
                aria-labelledby={`tab-${batch.code}`}
                hidden={batch.code !== batchCode}
                tabIndex={batch.code === batchCode ? 0 : undefined}
              >
                {batch.code === batchCode && <BatchJournal code={batch.code} />}
              </div>
            ))}
          </div>
        ) : (
          <Empty title="Chưa có lô công khai">Hãy quay lại khi nhà vườn công bố lứa hoa mới.</Empty>
        )}
      </section>
    </>
  );
}
