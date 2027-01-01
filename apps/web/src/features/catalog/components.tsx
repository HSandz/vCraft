import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useChoiceHighlight } from '../../lib/use-choice-highlight';
import { BrandImage, hasBrandImage } from '../../components/brand-image';
import { Chip, Segmented } from '../../components/design';
import { Modal } from '../../components/drawer';
import { vnToday } from '../traceability/lot-phase';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Photo, Button, Field, ErrorState } from '../../components/ui';
import { SearchField, Select } from '../../components/controls';
import { Icon } from '../../components/icons';
import { date, money, unitName, decimal } from '../../lib/format';
import { notify } from '../../lib/notify';
import { keepUnits } from '../../lib/text';
import { Combobox } from '../../components/combobox';
import { useArtisanOptions } from '../artisans/options';
import { getArtisan } from '../artisans/api';
import { useSession } from '../auth/api';
import { cartKey, cartSaveKey, saveCartItem } from '../retail/api';
import { useFarmRelation } from '../retail/own-farm';
import { getCategories, type Product } from './api';
import { ProductPhotoLink } from './product-photo-link';
import styles from './catalog.module.css';
import marketStyles from './market.module.css';
import { lotNameParts } from '../traceability/lot-name';

export function ProductCard({
  product,
  seasonMonths,
  headingLevel = 2,
  priority = false,
  onQuickView,
  channel,
  stale = false,
  hideArtisan = false,
}: {
  product: Product;
  seasonMonths?: number[];
  headingLevel?: 2 | 3;
  priority?: boolean;
  channel?: string;
  onQuickView?: (slug: string) => void;
  stale?: boolean;
  hideArtisan?: boolean;
}) {
  const available = product.retailAvailable ?? product.canTransact;
  const offer = channel === 'wholesale' || available === false ? null : product.retailOffer;
  const variantId = offer?.isSample ? offer.id : undefined;
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  const outOfSeason = Boolean(
    seasonMonths?.length && !seasonMonths.includes(Number(vnToday().slice(5, 7))),
  );
  const relation = useFarmRelation(product.artisan.slug);
  const canQuickAdd = Boolean(offer && relation === 'none' && product.variantCount === 1);
  const parts = lotNameParts(product.name);
  const label = offer?.isSample ? 'Hộp mẫu' : offer?.label.split(' · ')[0];
  const specification = [parts.spec, label].filter(Boolean).join(' · ');
  // Hai góc chụp lấp cùng khung, kể cả thẻ đầu rộng gần trọn màn hình điện thoại.
  const photoSizes = priority
    ? '(max-width: 767px) 96vw, (min-width: 1680px) 28vw, 42vw'
    : '(max-width: 767px) 46vw, 34vw';
  const canChoose = offer && relation === 'none' && !canQuickAdd;
  const isWholesaleOnly = !offer && product.wholesaleEnabled !== false;
  const metaTagItems: {
    key: string;
    label: string;
    className?: string;
    icon?: 'sprout';
  }[] = [];
  if (isWholesaleOnly) {
    metaTagItems.push({
      key: 'wholesale',
      label: 'Giá sỉ tham khảo',
      className: marketStyles.metaTagWholesale,
    });
  }
  if (outOfSeason) {
    metaTagItems.push({
      key: 'season',
      label: 'Ngoài mùa',
      className: marketStyles.metaTagSeason,
    });
  }
  if (product.hasBatch) {
    metaTagItems.push({
      key: 'lot',
      label: 'Có nhật ký lô',
      className: marketStyles.metaTagLot,
      icon: 'sprout',
    });
  }
  if (offer && product.wholesaleEnabled && !channel) {
    metaTagItems.push({
      key: 'has-wholesale',
      label: 'Có bán sỉ',
    });
  }
  // Giữ số hàng nhãn, kể cả khi tên dài hoặc có nhiều nhãn. Khi lọc chỉ ẩn phần vẽ.
  const metaTags = metaTagItems.length > 0 && (
    <div className={marketStyles.metaTags}>
      {metaTagItems.map((tag, index) => (
        <span
          key={tag.key}
          data-secondary-tag={index > 0 ? 'true' : undefined}
          className={`${marketStyles.metaTag} ${tag.className ?? ''}`.trim()}
        >
          {tag.icon && <Icon name={tag.icon} />}
          {tag.label}
        </span>
      ))}
    </div>
  );
  const client = useQueryClient();
  const user = useSession().data?.user;
  const navigate = useNavigate();
  const quickAdd = useMutation({
    mutationKey: cartSaveKey,
    mutationFn: () => saveCartItem({ variantId: offer!.id, quantity: 1, add: true }),
    onSuccess: (cart) => {
      client.setQueryData([...cartKey, user?.id ?? 'guest'], cart);
      const line = cart.groups
        .flatMap((group) => group.items)
        .find((item) => item.variantId === offer!.id && !item.batchId);
      const unit = line
        ? (unitName[line.unit] ?? line.unit)
        : (unitName[offer!.unit] ?? offer!.unit);
      notify.success(`Đã thêm ${keepUnits(product.name)} vào giỏ`, {
        id: 'cart-added',
        description: line
          ? `+1 ${unit} · trong giỏ: ${line.quantity} ${unit} · ${cart.count} sản phẩm`
          : `Giỏ hàng có ${cart.count} sản phẩm`,
        ...(product.cover?.thumb && { image: product.cover.thumb }),
        action: { label: 'Thanh toán', onClick: () => navigate('/thanh-toan') },
        cancel: { label: 'Xem giỏ', onClick: () => navigate('/gio-hang') },
      });
    },
    onError: (error) => notify.failure(error),
  });
  return (
    <article
      className={marketStyles.card}
      data-stale={stale || undefined}
      data-storefront={hideArtisan || undefined}
    >
      <ProductPhotoLink
        slug={product.slug}
        variantId={variantId}
        className={marketStyles.photo}
        aria-label={`Xem ${product.name}`}
      >
        <Photo media={product.cover} alt="" priority={priority} sizes={photoSizes} />
        {!stale && product.hoverCover && (
          <span className={marketStyles.hoverCover} aria-hidden="true">
            <Photo media={product.hoverCover} alt="" sizes={photoSizes} />
          </span>
        )}
      </ProductPhotoLink>
      {!stale && specification && <span className={marketStyles.spec}>{specification}</span>}
      {!hideArtisan && (
        <div className={marketStyles.byline}>
          <Link to={`/nha-vuon/${product.artisan.slug}`}>{product.artisan.name}</Link>
          {Boolean(product.artisan.reviewCount) && (
            <span
              className={marketStyles.ratingBadge}
              aria-label={`${decimal(Number(product.artisan.averageRating ?? 0))} trên 5, ${product.artisan.reviewCount} đánh giá`}
            >
              <Icon name="star" />
              <strong>{decimal(Number(product.artisan.averageRating ?? 0))}</strong>
              <small>({product.artisan.reviewCount})</small>
            </span>
          )}
        </div>
      )}
      <Heading>
        <Link
          state={{ focusHeading: true }}
          to={`/hoa/${product.slug}` + (variantId ? '?quy-cach=' + variantId : '')}
        >
          {parts.title}
        </Link>
      </Heading>
      {specification && (
        <span
          className={`${marketStyles.inlineSpec} ${stale ? marketStyles.inlineSpecStale : ''}`.trim()}
          aria-hidden={stale || undefined}
        >
          {specification}
        </span>
      )}
      <div className={marketStyles.line}>
        {stale ? (
          <>
            <div className={`${marketStyles.offer} ${marketStyles.offerStale}`} aria-hidden="true">
              {offer || isWholesaleOnly ? (
                <p>
                  <strong>{'\u00A0'}</strong>
                </p>
              ) : (
                <p>{'\u00A0'}</p>
              )}
              {metaTags}
            </div>
            {(canQuickAdd || canChoose || onQuickView) && (
              <span className={marketStyles.actionPlaceholder} aria-hidden="true" />
            )}
          </>
        ) : (
          <>
            <div className={marketStyles.offer}>
              {offer ? (
                <p>
                  Lẻ <strong>{money(offer.price)}</strong> / {unitName[offer.unit] ?? offer.unit}
                </p>
              ) : isWholesaleOnly ? (
                <p>
                  Sỉ <strong>{money(product.referencePrice)}</strong> /{' '}
                  {unitName[product.unit] ?? product.unit}
                </p>
              ) : (
                <p>Tạm hết hàng</p>
              )}
              {metaTags}
            </div>
            {canQuickAdd && (
              <button
                type="button"
                className={marketStyles.add}
                disabled={quickAdd.isPending}
                onClick={() => quickAdd.mutate()}
                title="Thêm vào giỏ"
                aria-label={quickAdd.isPending ? 'Đang thêm…' : 'Thêm vào giỏ'}
              >
                <Icon name="shoppingBag" />
                <span>{quickAdd.isPending ? 'Đang thêm…' : 'Thêm vào giỏ'}</span>
              </button>
            )}
            {canChoose && !onQuickView && (
              <Link
                className={marketStyles.quick}
                aria-label="Chọn loại"
                to={`/hoa/${product.slug}?quy-cach=${offer.id}`}
                state={{ focusHeading: true }}
              >
                <Icon name="plus" /> <span>Chọn loại</span>
              </Link>
            )}
            {onQuickView && (
              <button
                type="button"
                className={marketStyles.quick}
                data-secondary={canQuickAdd || undefined}
                aria-haspopup="dialog"
                aria-label={canChoose ? 'Chọn loại · Xem nhanh và chọn quy cách' : 'Xem nhanh'}
                title={canChoose ? 'Xem nhanh và chọn quy cách' : 'Xem nhanh'}
                onClick={() => onQuickView(product.slug)}
              >
                <Icon name={canChoose ? 'plus' : 'eye'} />
                <span>{canChoose ? 'Chọn loại' : 'Xem nhanh'}</span>
              </button>
            )}
          </>
        )}
      </div>
    </article>
  );
}
export function CatalogSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className={marketStyles.collection} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={marketStyles.card}>
          <div className={`${marketStyles.photo} ${marketStyles.skeletonBlock}`} />
          <div className={marketStyles.byline}>
            <span className={marketStyles.skeletonLine} style={{ width: '48%' }} />
          </div>
          <div className={marketStyles.skeletonTitle} />
          <div className={marketStyles.line}>
            <div className={marketStyles.offer}>
              <span className={marketStyles.pricePlaceholder} />
              <span className={marketStyles.metaPlaceholder} />
            </div>
            <span className={marketStyles.actionPlaceholder} />
          </div>
        </div>
      ))}
    </div>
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

export function FilterSearch({
  label,
  name = 'tim',
  inputId,
  placeholder,
  value,
  submit,
}: {
  label: string;
  name?: string;
  inputId?: string;
  placeholder: string;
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
        id={inputId}
        label={label}
        name={name}
        maxLength={100}
        value={draft}
        onValue={(draft) => setSearch({ value, draft })}
        placeholder={placeholder}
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

function FlowerThumbnail({ slug, elevated = false }: { slug: string; elevated?: boolean }) {
  const still = `${slug}-still`;
  const hasPhoto = hasBrandImage(still);
  return (
    <span className={`${styles.swatch} ${elevated && hasPhoto ? styles.swatchPhoto : ''}`.trim()}>
      {hasPhoto ? <BrandImage name={still} sizes="40px" alt="" /> : <Icon name="flower" />}
    </span>
  );
}

function ArtisanCategoryRail({
  categories,
  value,
  onChange,
}: {
  categories: { slug: string; name: string }[];
  value: string;
  onChange: (slug: string) => void;
}) {
  const options = useMemo(
    () => [
      { value: '', label: 'Tất cả loại hoa', hasPhoto: false },
      ...categories.map((item) => ({
        value: item.slug,
        label: item.name,
        hasPhoto: hasBrandImage(`${item.slug}-still`),
      })),
    ],
    [categories],
  );
  const scrollerRef = useRef<HTMLDivElement>(null);
  const { trackRef, overlayRef, select } = useChoiceHighlight(options, value, onChange, 'auto');

  useEffect(() => {
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    if (!scroller || !track || scroller.scrollWidth <= scroller.clientWidth + 1) return;
    const active = track.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!active) return;
    const box = scroller.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    const rightLimit = box.right - 32;
    const smooth =
      document.documentElement.dataset.input === 'pointer' &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (item.left < box.left) {
      scroller.scrollBy({
        left: item.left - box.left - 4,
        behavior: smooth ? 'smooth' : 'instant',
      });
    } else if (item.right > rightLimit) {
      scroller.scrollBy({
        left: item.right - rightLimit,
        behavior: smooth ? 'smooth' : 'instant',
      });
    }
  }, [trackRef, value, options.length]);

  return (
    <div ref={scrollerRef} className={styles.categoryChips} role="group" aria-label="Loại hoa">
      <div ref={trackRef} className={styles.categoryTrack}>
        {options.map((opt) => (
          <button
            key={opt.value || 'all'}
            type="button"
            data-choice=""
            aria-pressed={value === opt.value}
            className={styles.categoryItem}
            onClick={() => select(opt.value)}
          >
            {opt.value ? (
              <FlowerThumbnail slug={opt.value} elevated />
            ) : (
              <span className={styles.swatch}>
                <Icon name="layoutGrid" />
              </span>
            )}
            <span className={styles.categoryLabel}>{opt.label}</span>
          </button>
        ))}
        <div ref={overlayRef} className={styles.categoryActiveLayer} aria-hidden="true">
          {options.map((opt) => (
            <span
              key={opt.value || 'all'}
              className={styles.categoryActiveItem}
              data-label={opt.label}
            >
              <span className={styles.swatch}>
                {opt.value ? (
                  opt.hasPhoto ? null : (
                    <Icon name="flower" />
                  )
                ) : (
                  <Icon name="layoutGrid" />
                )}
              </span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function CatalogFilters({
  total,
  artisan = false,
  children,
}: {
  total?: number;
  artisan?: boolean;
  children: React.ReactNode;
}) {
  const { params, update, setParams } = useFilters();
  const [showCategories, setShowCategories] = useState(false);
  const [sheet, setSheet] = useState(false);
  const market = useRef<HTMLDivElement>(null);
  function chooseCategory(slug: string) {
    setShowCategories(false);
    update('phan-loai', slug);
    const list = market.current;
    if (list && list.getBoundingClientRect().top < 0) list.scrollIntoView({ block: 'start' });
  }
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
  const minRating = params.get('danh-gia') ?? '';
  const inStockOnly = params.get('con-hang') === '1';
  // Kênh mua đã hiển thị trực tiếp ở thanh chọn kênh trên banner đầu trang, không lặp lại trong số đếm Lọc hay chip.
  const count = artisan
    ? 0
    : [grower, form, minRating, inStockOnly, month, harvest].filter(Boolean).length;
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
        minRating ? { key: 'danh-gia', label: `Từ ${minRating}★ trở lên` } : null,
        inStockOnly ? { key: 'con-hang', label: 'Chỉ còn hàng' } : null,
        grower
          ? {
              key: 'nha-vuon',
              label: `Nhà vườn: ${gardenOptions.find((item) => item.value === grower)?.label ?? grower}`,
            }
          : null,
      ].filter((item): item is { key: string; label: string } => item !== null);
  const categoryGroup = (
    <div
      className={artisan ? styles.categoryChips : marketStyles.categories}
      role="group"
      aria-label="Loại hoa"
    >
      <Chip selected={!category} onClick={() => chooseCategory('')}>
        <span className={styles.swatch}>
          <Icon name="layoutGrid" />
        </span>
        Tất cả loại hoa
      </Chip>
      {categories.data?.map((item) => (
        <Chip
          key={item.slug}
          selected={category === item.slug}
          onClick={() => chooseCategory(item.slug)}
        >
          <FlowerThumbnail slug={item.slug} />
          {item.name}
        </Chip>
      ))}
    </div>
  );
  const selectedCategory = categories.data?.find((item) => item.slug === category);
  return (
    <div ref={market} className={artisan ? styles.market : marketStyles.market}>
      <div className={artisan ? `${styles.filters} ${styles.filtersNoSheet}` : marketStyles.tools}>
        {!artisan && (
          <button
            type="button"
            aria-haspopup="dialog"
            className={marketStyles.typeButton}
            onClick={() => setShowCategories(true)}
          >
            <span>{selectedCategory?.name ?? 'Loại hoa'}</span> <Icon name="chevron" />
          </button>
        )}
        <FilterSearch
          inputId={artisan ? undefined : 'catalog-search'}
          placeholder={artisan ? 'Tìm tên nhà vườn…' : 'Tìm tên hoa…'}
          label={artisan ? 'Tìm nhà vườn' : 'Tìm hoa'}
          value={query}
          submit={search}
        />
        {!artisan && (
          <Button
            type="button"
            tone="secondary"
            className={marketStyles.filter}
            aria-haspopup="dialog"
            onClick={() => setSheet(true)}
          >
            <Icon name="filter" />
            Lọc{count > 0 && ` (${count})`}
          </Button>
        )}
        {!artisan && (
          <select
            aria-label="Thứ tự hiển thị"
            className={marketStyles.sort}
            value={sort}
            onChange={(e) => update('sap-xep', e.target.value)}
          >
            {Object.entries(sortLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        )}
        {artisan && (
          <ArtisanCategoryRail
            categories={categories.data ?? []}
            value={category}
            onChange={chooseCategory}
          />
        )}
        {!artisan && (
          <Modal
            open={showCategories}
            title="Chọn loại hoa"
            closeLabel="Đóng danh sách loại hoa"
            onClose={() => setShowCategories(false)}
          >
            {categoryGroup}
          </Modal>
        )}
        {categories.isError && (
          <ErrorState error={categories.error} retry={() => void categories.refetch()} />
        )}
        {gardens.isError && !artisan && (
          <ErrorState error={gardens.error} retry={() => void gardens.refetch()} />
        )}
      </div>
      {!artisan && (
        <Modal
          open={sheet}
          title="Bộ lọc"
          closeLabel="Đóng bộ lọc"
          onClose={() => setSheet(false)}
          footer={
            <>
              <Button
                type="button"
                tone="quiet"
                onClick={() => setParams({}, { preventScrollReset: true })}
              >
                Xóa bộ lọc
              </Button>
              <Button type="button" onClick={() => setSheet(false)}>
                {total === undefined ? 'Đóng' : `Xem ${total.toLocaleString('vi-VN')} kết quả`}
              </Button>
            </>
          }
        >
          <div className={styles.filterFields}>
            <Segmented
              label="Dạng hoa"
              options={forms}
              value={form}
              onChange={(value) => update('dang', value)}
            />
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
            <label className={styles.checkRow}>
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(event) => update('con-hang', event.target.checked ? '1' : '')}
              />
              Chỉ hiển thị sản phẩm đang còn hàng / tồn lô
            </label>
          </div>
        </Modal>
      )}
      <div className={artisan ? styles.results : marketStyles.results}>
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
                <Icon name="close" />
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
        {children}
      </div>
    </div>
  );
}
export function Updated({ value }: { value: string }) {
  return <small className={styles.muted}>Cập nhật {date(value)}</small>;
}
