import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Photo, Button, Field, ErrorState } from '../../components/ui';
import { date, money, unitName } from '../../lib/format';
import { apiFetch } from '../../lib/api';
import type { Page } from '../../lib/types';
import { getCategories, type Product } from './api';
import styles from './catalog.module.css';

export function ProductCard({ product }: { product: Product }) {
  return (
    <article className={styles.productCard}>
      <Link
        className={styles.imageLink}
        to={`/hoa/${product.slug}`}
        aria-label={`Xem ${product.name}`}
      >
        <Photo media={product.cover} alt={product.name} />
      </Link>
      <div className={styles.productMeta}>
        <span>{product.category?.name}</span>
        <span>{unitName[product.unit]}</span>
      </div>
      <h3>
        <Link to={`/hoa/${product.slug}`}>{product.name}</Link>
      </h3>
      <Link className={styles.artisanLink} to={`/nha-vuon/${product.artisan.slug}`}>
        {product.artisan.name}
      </Link>
      <p className={styles.price}>
        {money(product.referencePrice)}
        <small> / {unitName[product.unit]} · tham khảo</small>
      </p>
    </article>
  );
}
export function PageIntro({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={styles.pageIntro}>
      <h1>{title}</h1>
      <p>{children}</p>
    </div>
  );
}
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'trang') next.delete('trang');
    setParams(next, { flushSync: true, preventScrollReset: true });
  };
  const page = Math.max(1, Number(params.get('trang')) || 1);
  return { params, update, page, setParams };
}
export function CatalogFilters({ artisan = false }: { artisan?: boolean }) {
  const { params, update, setParams } = useFilters();
  const categories = useQuery({ queryKey: ['categories'], queryFn: getCategories });
  const gardens = useQuery({
    queryKey: ['artisan-options'],
    queryFn: () => apiFetch<Page<{ slug: string; name: string }>>('/api/artisans?pageSize=48'),
    enabled: !artisan,
  });
  return (
    <>
      <form
        key={params.toString()}
        className={styles.filters}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const next = new URLSearchParams();
          data.forEach((value, key) => {
            if (String(value).trim()) next.set(key, String(value).trim());
          });
          setParams(next, { flushSync: true, preventScrollReset: true });
        }}
      >
        <Field name="tim" label={artisan ? 'Tìm nhà vườn' : 'Tìm hoa'}>
          <input
            id="tim"
            name="tim"
            type="search"
            maxLength={100}
            defaultValue={params.get('tim') ?? ''}
            placeholder={artisan ? 'Tên nhà vườn…' : 'Tên hoa bạn muốn tìm…'}
          />
        </Field>
        <Field name="phan-loai" label="Loại hoa">
          <select
            id="phan-loai"
            name="phan-loai"
            value={params.get('phan-loai') ?? ''}
            onChange={(event) => update('phan-loai', event.target.value)}
          >
            <option value="">Tất cả loại hoa</option>
            {categories.data?.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        {!artisan && (
          <>
            <Field name="nha-vuon" label="Nhà vườn">
              <select
                id="nha-vuon"
                name="nha-vuon"
                value={params.get('nha-vuon') ?? ''}
                onChange={(e) => update('nha-vuon', e.target.value)}
              >
                <option value="">Tất cả nhà vườn</option>
                {gardens.data?.items.map((a) => (
                  <option key={a.slug} value={a.slug}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field name="dang" label="Dạng hoa">
              <select
                name="dang"
                id="dang"
                value={params.get('dang') ?? ''}
                onChange={(event) => update('dang', event.target.value)}
              >
                <option value="">Tất cả dạng</option>
                <option value="cut">Hoa cắt cành</option>
                <option value="pot">Hoa chậu</option>
                <option value="seedling">Cây giống</option>
                <option value="arrangement">Bó, lẵng hoa</option>
              </select>
            </Field>
            <Field name="sap-xep" label="Sắp xếp">
              <select
                id="sap-xep"
                name="sap-xep"
                value={params.get('sap-xep') ?? 'newest'}
                onChange={(event) => update('sap-xep', event.target.value)}
              >
                <option value="newest">Mới nhất</option>
                <option value="price_asc">Giá tăng dần</option>
                <option value="price_desc">Giá giảm dần</option>
              </select>
            </Field>
          </>
        )}
        <Button type="submit">Tìm kiếm</Button>
        <Button type="button" tone="quiet" onClick={() => setParams({})}>
          Xóa bộ lọc
        </Button>
      </form>
      {categories.isError && (
        <ErrorState error={categories.error} retry={() => void categories.refetch()} />
      )}
      {gardens.isError && !artisan && (
        <ErrorState error={gardens.error} retry={() => void gardens.refetch()} />
      )}
    </>
  );
}
export function Updated({ value }: { value: string }) {
  return <small className={styles.muted}>Cập nhật {date(value)}</small>;
}
