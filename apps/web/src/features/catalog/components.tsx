import { useCallback, useEffect, useState } from 'react';
import { Chip, Segmented, Sheet } from '../../components/design';
import { vnToday } from '../traceability/lot-phase';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Photo, Button, Field, ErrorState } from '../../components/ui';
import { SearchField, Select } from '../../components/controls';
import { Icon } from '../../components/icons';
import { date, money, unitName } from '../../lib/format';
import { apiFetch } from '../../lib/api';
import { useMinWidth } from '../../lib/media-query';
import { keepUnits } from '../../lib/text';
import type { Page } from '../../lib/types';
import { getCategories, type Product } from './api';
import styles from './catalog.module.css';

export function ProductCard({
  product,
  seasonMonths,
  headingLevel = 2,
  priority = false,
}: {
  product: Product;
  seasonMonths?: number[];
  headingLevel?: 2 | 3;
  priority?: boolean;
}) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const showArtisanLink = useMinWidth(768);
  const outOfSeason = Boolean(
    seasonMonths?.length && !seasonMonths.includes(Number(vnToday().slice(5, 7))),
  );
  return (
    <article className={styles.productCard}>
      <Link
        className={styles.imageLink}
        to={`/hoa/${product.slug}`}
        aria-label={`Xem ${product.name}`}
      >
        <Photo
          media={product.cover}
          alt={product.name}
          priority={priority}
          sizes={priority ? '(max-width: 767px) 46vw, (max-width: 1100px) 30vw, 22vw' : undefined}
        />
      </Link>
      <Heading>
        <Link to={`/hoa/${product.slug}`}>{keepUnits(product.name)}</Link>
      </Heading>
      {showArtisanLink ? (
        <Link className={styles.artisanLink} to={`/nha-vuon/${product.artisan.slug}`}>
          {product.artisan.name}
        </Link>
      ) : (
        <span className={styles.artisanLink}>{product.artisan.name}</span>
      )}
      <p className={styles.cardPrice}>
        {money(product.referencePrice)} / {unitName[product.unit] ?? product.unit}
      </p>
      {outOfSeason && <p className={styles.outOfSeason}>Ngoài mùa</p>}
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
      if (key === 'phan-loai') next.delete('loai');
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
      <SearchField
        label={label}
        name="tim"
        maxLength={100}
        value={draft}
        onValue={(draft) => setSearch({ value, draft })}
        placeholder={label === 'Tìm hoa' ? 'Tìm tên hoa…' : 'Tìm tên nhà vườn…'}
      />
    </form>
  );
}

const sortLabels: Record<string, string> = {
  newest: 'Mới nhất',
  price_asc: 'Giá tăng dần',
  price_desc: 'Giá giảm dần',
};

export function CatalogFilters({ artisan = false }: { artisan?: boolean }) {
  const { params, update, setParams } = useFilters();
  const [sheet, setSheet] = useState(false);
  const query = params.get('tim') ?? '';
  const category = params.get('phan-loai') ?? params.get('loai') ?? '';
  const grower = params.get('nha-vuon') ?? '';
  const search = useCallback((value: string) => update('tim', value), [update]);
  const categories = useQuery({ queryKey: ['categories'], queryFn: getCategories });
  const gardens = useQuery({
    queryKey: ['artisan-options'],
    queryFn: async () => {
      const items: { slug: string; name: string }[] = [];
      for (let current = 1; current <= 10; current += 1) {
        const result = await apiFetch<Page<{ slug: string; name: string }>>(
          `/api/artisans?pageSize=48&page=${current}`,
        );
        items.push(...result.items);
        if (items.length >= result.total || !result.items.length) break;
      }
      return { items };
    },
    enabled: !artisan,
  });
  const sort = params.get('sap-xep') ?? 'newest';
  const form = params.get('dang') ?? '';
  const count = artisan ? 0 : [grower, form, sort !== 'newest'].filter(Boolean).length;
  const activeFilters = artisan
    ? []
    : [
        form
          ? {
              key: 'dang',
              label: `Dạng: ${forms.find((item) => item.value === form)?.label ?? form}`,
            }
          : null,
        grower
          ? {
              key: 'nha-vuon',
              label: `Nhà vườn: ${gardens.data?.items.find((item) => item.slug === grower)?.name ?? grower}`,
            }
          : null,
        sort !== 'newest'
          ? { key: 'sap-xep', label: `Sắp xếp: ${sortLabels[sort] ?? sort}` }
          : null,
      ].filter((item): item is { key: string; label: string } => item !== null);
  return (
    <>
      <div className={artisan ? `${styles.filters} ${styles.filtersNoSheet}` : styles.filters}>
        <FilterSearch label={artisan ? 'Tìm nhà vườn' : 'Tìm hoa'} value={query} submit={search} />
        {!artisan && (
          <Button
            type="button"
            tone="secondary"
            className={styles.filterButton}
            aria-haspopup="dialog"
            onClick={() => setSheet(true)}
          >
            <Icon name="filter" />
            Lọc{count > 0 && ` (${count})`}
          </Button>
        )}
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
        {!artisan && (
          <Sheet open={sheet} title="Bộ lọc" onClose={() => setSheet(false)}>
            <div className={styles.filterFields}>
              <Segmented
                label="Dạng hoa"
                options={forms}
                value={form}
                onChange={(value) => update('dang', value)}
              />
              <Field name="sap-xep" label="Sắp xếp">
                <Select
                  id="sap-xep"
                  name="sap-xep"
                  value={sort}
                  onChange={(event) => update('sap-xep', event.target.value)}
                >
                  <option value="newest">Mới nhất</option>
                  <option value="price_asc">Giá tăng dần</option>
                  <option value="price_desc">Giá giảm dần</option>
                </Select>
              </Field>
              <Field name="nha-vuon-loc" label="Nhà vườn">
                <Select
                  id="nha-vuon-loc"
                  name="nha-vuon"
                  value={grower}
                  onChange={(event) => update('nha-vuon', event.target.value)}
                >
                  <option value="">Tất cả nhà vườn</option>
                  {gardens.data?.items.map((garden) => (
                    <option key={garden.slug} value={garden.slug}>
                      {garden.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className={styles.filterFooter}>
                <Button
                  type="button"
                  tone="quiet"
                  onClick={() => setParams({}, { preventScrollReset: true })}
                >
                  Xóa bộ lọc
                </Button>
                <Button type="button" onClick={() => setSheet(false)}>
                  Xem kết quả
                </Button>
              </div>
            </div>
          </Sheet>
        )}
        {categories.isError && (
          <ErrorState error={categories.error} retry={() => void categories.refetch()} />
        )}
        {gardens.isError && !artisan && (
          <ErrorState error={gardens.error} retry={() => void gardens.refetch()} />
        )}
      </div>
      {activeFilters.length > 0 && (
        <div className={styles.activeFilters} aria-label="Bộ lọc đang áp dụng">
          {activeFilters.map((item) => (
            <button
              key={item.key}
              type="button"
              className={styles.activeChip}
              onClick={() => update(item.key, '')}
              aria-label={`Bỏ ${item.label}`}
            >
              <span>{item.label}</span>
              <span aria-hidden="true">×</span>
            </button>
          ))}
          <button
            type="button"
            className={styles.clearFilters}
            onClick={() => setParams({}, { preventScrollReset: true })}
          >
            Xóa bộ lọc
          </button>
        </div>
      )}
    </>
  );
}
export function Updated({ value }: { value: string }) {
  return <small className={styles.muted}>Cập nhật {date(value)}</small>;
}
