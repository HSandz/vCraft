import { useCallback, useEffect, useState } from 'react';
import { Chip, Segmented, Sheet } from '../../components/design';
import { vnToday } from '../traceability/lot-phase';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Photo, Button, Field, ErrorState } from '../../components/ui';
import { SearchField, Select } from '../../components/controls';
import { Icon } from '../../components/icons';
import { date, money, unitName, decimal } from '../../lib/format';
import { keepUnits } from '../../lib/text';
import { Combobox } from '../../components/combobox';
import { useArtisanOptions } from '../artisans/options';
import { getArtisan } from '../artisans/api';
import { getCategories, type Product } from './api';
import { ProductPhotoLink } from './product-photo-link';
import styles from './catalog.module.css';

export function ProductCard({
  product,
  seasonMonths,
  headingLevel = 2,
  priority = false,
  onQuickView,
}: {
  product: Product;
  seasonMonths?: number[];
  headingLevel?: 2 | 3;
  priority?: boolean;
  onQuickView?: (slug: string) => void;
}) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const outOfSeason = Boolean(
    seasonMonths?.length && !seasonMonths.includes(Number(vnToday().slice(5, 7))),
  );
  return (
    <article className={styles.productCard}>
      <ProductPhotoLink
        slug={product.slug}
        className={styles.imageLink}
        aria-label={`Xem ${product.name}`}
      >
        <Photo
          media={product.cover}
          alt={product.name}
          priority={priority}
          sizes={priority ? '(max-width: 767px) 46vw, (max-width: 1100px) 30vw, 22vw' : undefined}
        />
        {product.hoverCover && (
          <span className={styles.hoverCover} aria-hidden="true">
            <Photo
              media={product.hoverCover}
              alt=""
              sizes="(max-width: 767px) 46vw, (max-width: 1100px) 30vw, 22vw"
            />
          </span>
        )}
      </ProductPhotoLink>
      <Heading>
        <Link to={`/hoa/${product.slug}`}>{keepUnits(product.name)}</Link>
      </Heading>
      <Link className={styles.artisanLink} to={`/nha-vuon/${product.artisan.slug}`}>
        {product.artisan.name}
      </Link>
      <p className={styles.cardPrice}>
        {money(product.referencePrice)} / {unitName[product.unit] ?? product.unit}
      </p>
      {(Boolean(product.artisan.reviewCount) ||
        product.hasBatch ||
        product.isSampleBox ||
        product.retailEnabled ||
        (product.variantCount ?? 0) > 0) && (
        <div className={styles.cardMeta}>
          {Boolean(product.artisan.reviewCount) && (
            <span>
              ★ {decimal(Number(product.artisan.averageRating ?? 0))} ({product.artisan.reviewCount}
              )
            </span>
          )}
          {product.hasBatch && <span className={styles.channelTag}>Có nhật ký lô</span>}
          {product.isSampleBox && <span className={styles.channelTag}>Hộp mẫu</span>}
          {product.retailEnabled && product.retailPrice && (
            <span className={styles.channelTag}>Bán lẻ {money(product.retailPrice)}</span>
          )}
          {(product.variantCount ?? 0) > 1 && <span>{product.variantCount} phân loại</span>}
        </div>
      )}
      {outOfSeason && <p className={styles.outOfSeason}>Ngoài mùa</p>}
      {onQuickView && (
        <button
          type="button"
          className={styles.quickViewBtn}
          onClick={() => onQuickView(product.slug)}
        >
          Xem nhanh
        </button>
      )}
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
const channels = [
  { value: '', label: 'Tất cả' },
  { value: 'wholesale', label: 'Bán sỉ' },
  { value: 'retail', label: 'Bán lẻ' },
  { value: 'sample', label: 'Hộp mẫu' },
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
  best_selling: 'Bán chạy',
  top_rated: 'Đánh giá cao',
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
  const gardens = useArtisanOptions(!artisan && sheet);
  const selectedGarden = useQuery({
    queryKey: ['artisan', grower],
    queryFn: ({ signal }) => getArtisan(grower, signal),
    enabled: !artisan && Boolean(grower),
  });
  const gardenOptions = [...gardens.options];
  if (grower && !gardenOptions.some(({ value }) => value === grower)) {
    gardenOptions.unshift({ value: grower, label: selectedGarden.data?.name ?? grower });
  }
  const month = params.get('thang');
  const harvest = params.get('thu-hoach');
  const sort = params.get('sap-xep') ?? 'newest';
  const form = params.get('dang') ?? '';
  const channel = params.get('kenh') ?? '';
  const minRating = params.get('danh-gia') ?? '';
  const inStockOnly = params.get('con-hang') === '1';
  const count = artisan
    ? 0
    : [grower, form, channel, minRating, inStockOnly, month, harvest, sort !== 'newest'].filter(
        Boolean,
      ).length;
  const activeFilters = artisan
    ? []
    : [
        month ? { key: 'thang', label: `Mùa hoa tháng ${month}` } : null,
        harvest
          ? { key: 'thu-hoach', label: harvest === 'growing' ? 'Còn trên luống' : 'Sắp thu hoạch' }
          : null,
        form
          ? {
              key: 'dang',
              label: `Dạng: ${forms.find((item) => item.value === form)?.label ?? form}`,
            }
          : null,
        channel
          ? {
              key: 'kenh',
              label: `Kênh: ${channels.find((item) => item.value === channel)?.label ?? channel}`,
            }
          : null,
        minRating ? { key: 'danh-gia', label: `Từ ${minRating}★ trở lên` } : null,
        inStockOnly ? { key: 'con-hang', label: 'Chỉ còn hàng' } : null,
        grower
          ? {
              key: 'nha-vuon',
              label: `Nhà vườn: ${gardenOptions.find((item) => item.value === grower)?.label ?? grower}`,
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
              <Segmented
                label="Kênh mua"
                options={channels}
                value={channel}
                onChange={(value) => update('kenh', value)}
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
                  <option value="best_selling">Bán chạy</option>
                  <option value="top_rated">Đánh giá cao</option>
                </Select>
              </Field>
              <Field name="danh-gia" label="Đánh giá nhà vườn">
                <Select
                  id="danh-gia"
                  name="danh-gia"
                  value={minRating}
                  onChange={(event) => update('danh-gia', event.target.value)}
                >
                  <option value="">Mọi mức đánh giá</option>
                  <option value="4">Từ 4★ trở lên</option>
                  <option value="4.5">Từ 4.5★ trở lên</option>
                </Select>
              </Field>
              <label className={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(event) => update('con-hang', event.target.checked ? '1' : '')}
                />
                Chỉ hiển thị sản phẩm đang còn hàng / tồn lô
              </label>
              <Combobox
                name="nha-vuon"
                label="Nhà vườn"
                options={gardenOptions}
                value={grower}
                onValueChange={(value) => update('nha-vuon', value)}
                onSearchChange={gardens.setText}
                placeholder="Tất cả nhà vườn"
                status={
                  gardens.isFetching ? <span role="status">Đang tìm nhà vườn…</span> : undefined
                }
              />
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
