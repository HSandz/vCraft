import { useCallback, useEffect, useId, useState } from 'react';
import { Chip, PriceTag, Segmented, Sheet } from '../../components/design';
import { vnToday } from '../traceability/lot-phase';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Photo, Button, Field, ErrorState } from '../../components/ui';
import { date, unitName } from '../../lib/format';
import { apiFetch } from '../../lib/api';
import type { Page } from '../../lib/types';
import { getCategories, type Product } from './api';
import styles from './catalog.module.css';

export function ProductCard({
  product,
  seasonMonths,
  headingLevel = 2,
}: {
  product: Product;
  seasonMonths?: number[];
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const inSeason = seasonMonths?.includes(Number(vnToday().slice(5, 7)));
  return (
    <article className={styles.productCard}>
      <Link
        className={styles.imageLink}
        to={`/hoa/${product.slug}`}
        aria-label={`Xem ${product.name}`}
      >
        <Photo media={product.cover} alt={product.name} />
      </Link>
      {inSeason && <span className={styles.inSeason}>Đang mùa</span>}
      <Heading>
        <Link to={`/hoa/${product.slug}`}>{product.name}</Link>
      </Heading>
      <Link className={styles.artisanLink} to={`/nha-vuon/${product.artisan.slug}`}>
        {product.artisan.name}
      </Link>
      <PriceTag
        price={product.referencePrice}
        unit={unitName[product.unit]}
        compact
        showUnit={false}
      />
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
  const update = useCallback(
    (key: string, value: string) => {
      const next = new URLSearchParams(params);
      if (value) next.set(key, value);
      else next.delete(key);
      if (key !== 'trang') next.delete('trang');
      if (next.toString() !== params.toString())
        setParams(next, { flushSync: true, preventScrollReset: true });
    },
    [params, setParams],
  );
  const page = Math.max(1, Number(params.get('trang')) || 1);
  return { params, update, page, setParams };
}
const forms = [
  { value: '', label: 'Tất cả' },
  { value: 'cut', label: 'Cắt cành' },
  { value: 'pot', label: 'Chậu' },
  { value: 'seedling', label: 'Cây giống' },
  { value: 'arrangement', label: 'Bó, lẵng' },
];

function FilterSearch({
  label,
  value,
  submit,
}: {
  label: string;
  value: string;
  submit: (value: string) => void;
}) {
  const [search, setSearch] = useState({ value, draft: value });
  if (search.value !== value) setSearch({ value, draft: value });
  const draft = search.value === value ? search.draft : value;
  const clean = draft.trim();
  useEffect(() => {
    if (clean === value) return;
    const timeout = window.setTimeout(() => submit(clean), 400);
    return () => window.clearTimeout(timeout);
  }, [clean, value, submit]);
  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        submit(clean);
      }}
    >
      <Field name="tim" label={label}>
        <input
          id="tim"
          name="tim"
          type="search"
          maxLength={100}
          value={draft}
          onChange={(event) => setSearch({ value, draft: event.target.value })}
          placeholder={label === 'Tìm hoa' ? 'Tên hoa bạn muốn tìm…' : 'Tên nhà vườn…'}
        />
      </Field>
    </form>
  );
}

export function CatalogFilters({ artisan = false }: { artisan?: boolean }) {
  const { params, update, setParams } = useFilters();
  const [sheet, setSheet] = useState(false);
  const popover = useId();
  const query = params.get('tim') ?? '';
  const category = params.get('phan-loai') ?? '';
  const grower = params.get('nha-vuon') ?? '';
  const search = useCallback((value: string) => update('tim', value), [update]);
  const categories = useQuery({ queryKey: ['categories'], queryFn: getCategories });
  const gardens = useQuery({
    queryKey: ['artisan-options'],
    queryFn: () => apiFetch<Page<{ slug: string; name: string }>>('/api/artisans?pageSize=48'),
    enabled: !artisan,
  });
  const growerSelect = (id: string) => (
    <Field name={id} label="Nhà vườn">
      <select id={id} value={grower} onChange={(event) => update('nha-vuon', event.target.value)}>
        <option value="">Tất cả nhà vườn</option>
        {gardens.data?.items.map((garden) => (
          <option key={garden.slug} value={garden.slug}>
            {garden.name}
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <div className={styles.filters}>
      <FilterSearch label={artisan ? 'Tìm nhà vườn' : 'Tìm hoa'} value={query} submit={search} />
      <div className={styles.categoryChips} role="group" aria-label="Loại hoa">
        <Chip selected={!category} onClick={() => update('phan-loai', '')}>
          Tất cả loại hoa
        </Chip>
        {categories.data?.map((item) => (
          <Chip
            key={item.slug}
            selected={category === item.slug}
            onClick={() => update('phan-loai', item.slug)}
          >
            {item.name}
          </Chip>
        ))}
      </div>
      <div className={styles.filterActions}>
        {!artisan && (
          <>
            <Segmented
              label="Dạng hoa"
              options={forms}
              value={params.get('dang') ?? ''}
              onChange={(value) => update('dang', value)}
            />
            <Field name="sap-xep" label="Sắp xếp">
              <select
                id="sap-xep"
                value={params.get('sap-xep') ?? 'newest'}
                onChange={(event) => update('sap-xep', event.target.value)}
              >
                <option value="newest">Mới nhất</option>
                <option value="price_asc">Giá tăng dần</option>
                <option value="price_desc">Giá giảm dần</option>
              </select>
            </Field>
            <Button
              type="button"
              tone="quiet"
              className={styles.desktopFilter}
              popoverTarget={popover}
            >
              Lọc thêm{grower && ' (1)'}
            </Button>
            <div id={popover} popover="auto" className={styles.filterPopover}>
              {growerSelect('nha-vuon-loc')}
            </div>
            <Button
              type="button"
              tone="quiet"
              className={styles.mobileFilter}
              aria-haspopup="dialog"
              onClick={() => setSheet(true)}
            >
              Lọc thêm{grower && ' (1)'}
            </Button>
            <Sheet open={sheet} title="Lọc thêm" onClose={() => setSheet(false)}>
              {growerSelect('nha-vuon-loc-mobile')}
            </Sheet>
          </>
        )}
        <Button
          type="button"
          tone="quiet"
          onClick={() => setParams({}, { preventScrollReset: true })}
        >
          Xóa bộ lọc
        </Button>
      </div>
      {categories.isError && (
        <ErrorState error={categories.error} retry={() => void categories.refetch()} />
      )}
      {gardens.isError && !artisan && (
        <ErrorState error={gardens.error} retry={() => void gardens.refetch()} />
      )}
    </div>
  );
}
export function Updated({ value }: { value: string }) {
  return <small className={styles.muted}>Cập nhật {date(value)}</small>;
}
