import { useId, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Drawer } from '../../components/drawer';
import { PanelPresence } from '../../components/panel-presence';
import { Icon } from '../../components/icons';
import { ActionLink, Button, Empty, Photo, StatusPill } from '../../components/ui';
import { money, unitName } from '../../lib/format';
import { notify } from '../../lib/notify';
import type { Category, Media, Page } from '../../lib/types';
import {
  createProductVariant,
  saveProduct,
  updateProductVariant,
  type Product,
  type ProductVariant,
  type WholesaleTier,
} from './api';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, MoneyControl, useWrite } from '../workspace/forms';
import { FormLayout } from '../workspace/detail-layout';
import { QueryContent, Workspace } from '../workspace/layout';
import { MediaEditor } from '../workspace/media';
import styles from '../workspace/workspace.module.css';
import { ActionMenu } from '../workspace/action-menu';
import catalogStyles from './catalog.module.css';
import manageStyles from './manage.module.css';

type SortField = 'name' | 'price' | 'stock' | 'status';
type SortDir = 'asc' | 'desc';

const sortFields: SortField[] = ['name', 'price', 'stock', 'status'];

function productListParams(params: URLSearchParams) {
  const next = new URLSearchParams(params);
  next.delete('id');
  next.delete('tao');
  return next;
}

function hasActiveVariants(item: ManagedProductRow) {
  return (item.variantCount ?? 0) > 0;
}

function formatPriceRange(item: ManagedProductRow) {
  const unit = unitName[item.unit] ?? item.unit;
  const parts: string[] = [];
  if (item.wholesaleEnabled !== false) parts.push(`Sỉ ${money(item.referencePrice)}/${unit}`);
  if (item.retailEnabled && item.retailPrice != null)
    parts.push(`Lẻ ${money(item.retailPrice)}/${unit}`);
  return parts.length ? parts.join(' · ') : 'Chưa bật kênh bán';
}

function formatStockSummary(item: ManagedProductRow) {
  if (!item.stock.length) return 'Chưa có tồn';
  return item.stock
    .map(
      ({ unit, quantity }) =>
        `${BigInt(quantity).toLocaleString('vi-VN')} ${unitName[unit] ?? unit}`,
    )
    .join(' · ');
}

function ProductStatusBadge({ item }: { item: ManagedProductRow }) {
  if (item.status === 'visible' && !hasActiveVariants(item)) {
    return <StatusPill status="pending" label="Chưa có phân loại để bán" />;
  }
  return <StatusPill status={item.status} label={productStates[item.status]} />;
}

const endpoint = '/api/my/products';
const route = '/quan-ly/san-pham';
const productStates = { draft: 'Nháp', visible: 'Đang hiển thị', hidden: 'Tạm ẩn' };
const forms = { cut: 'Cắt cành', pot: 'Chậu', seedling: 'Cây giống', arrangement: 'Bó/lẵng' };

interface ProductSummary {
  id: string;
  name: string;
  slug: string;
  status: keyof typeof productStates;
  unit: string;
  referencePrice: number;
}
type ManagedProductRow = ProductSummary &
  Pick<
    Product,
    'form' | 'cover' | 'variantCount' | 'retailEnabled' | 'retailPrice' | 'wholesaleEnabled'
  > & {
    stock: { unit: string; quantity: string }[];
  };

interface ProductDetail extends ProductSummary {
  categoryId: string;
  form: string;
  description: string;
  bundleSize: number | null;
  specNote: string | null;
  minWholesaleQty: number | null;
  wholesaleEnabled?: boolean;
  retailEnabled?: boolean;
  retailPrice?: number | null;
  isSampleBox?: boolean;
  wholesaleTiers?: WholesaleTier[];
  variants?: ProductVariant[];
  seasonMonths: number[];
  featured: boolean;
  images: Media[];
  publicBatches: number;
}

export function MyProductsPage() {
  return (
    <Protected farm={{}}>
      <ProductWorkspace />
    </Protected>
  );
}

function ProductWorkspace() {
  const { params, setParams, page } = useListParams();
  const selected = params.get('id');
  const create = params.get('tao') === '1';
  const status = params.get('trang-thai') ?? '';
  const q = params.get('tim') ?? '';
  const sortField = sortFields.find((field) => field === params.get('sap-xep')) ?? 'name';
  const sortDir: SortDir = params.get('huong') === 'desc' ? 'desc' : 'asc';
  const filter = new URLSearchParams({ page: String(page), sort: sortField, dir: sortDir });
  const listParams = productListParams(params);
  const editLink = (id: string) =>
    `${route}?${new URLSearchParams({ id, ...Object.fromEntries(listParams) })}`;
  const createLink = `${route}?${new URLSearchParams({ tao: '1', ...Object.fromEntries(listParams) })}`;
  const listLink = listParams.size ? `${route}?${listParams}` : route;
  if (status) filter.set('status', status);
  if (q) filter.set('q', q);
  const list = useWorkspaceQuery<Page<ManagedProductRow>>(
    `${endpoint}?${filter}`,
    !create && !selected,
  );
  const item = useWorkspaceQuery<ProductDetail>(`${endpoint}/${selected ?? ''}`, Boolean(selected));
  const toggleSort = (field: SortField) => {
    const next = new URLSearchParams(listParams);
    next.set('sap-xep', field);
    next.set('huong', sortField === field && sortDir === 'asc' ? 'desc' : 'asc');
    next.delete('trang');
    setParams(next);
  };
  const clearedFilters = () => {
    const next = new URLSearchParams(listParams);
    ['tim', 'trang-thai', 'trang'].forEach((key) => next.delete(key));
    return next;
  };

  const ariaSort = (field: SortField): 'ascending' | 'descending' | 'none' =>
    sortField !== field ? 'none' : sortDir === 'asc' ? 'ascending' : 'descending';
  const sortMark = (field: SortField) =>
    sortField !== field ? '↕' : sortDir === 'asc' ? '↑' : '↓';

  return (
    <Workspace
      title={
        create
          ? 'Tạo sản phẩm'
          : selected
            ? item.data?.name || 'Chi tiết sản phẩm'
            : 'Sản phẩm của nhà vườn'
      }
      back={create || selected ? { to: listLink, label: 'Danh sách sản phẩm' } : undefined}
      actions={
        create || selected ? undefined : <ActionLink to={createLink}>Tạo sản phẩm</ActionLink>
      }
    >
      {create ? (
        <ProductEditor />
      ) : selected ? (
        <QueryContent query={item}>
          {(product) => <ProductEditor key={product.id} product={product} />}
        </QueryContent>
      ) : (
        <section className={`${styles.panel} ${manageStyles.productList}`}>
          <h2 data-list-title>Danh sách sản phẩm</h2>
          <ListFilters
            search={q}
            initialStatus={status}
            statuses={productStates}
            chips={[
              ...(q
                ? [
                    {
                      key: 'q',
                      label: `Từ khóa: ${q}`,
                      onRemove: () => {
                        const next = new URLSearchParams(params);
                        next.delete('tim');
                        next.delete('trang');
                        setParams(next);
                      },
                    },
                  ]
                : []),
              ...(status
                ? [
                    {
                      key: 'status',
                      label: `Trạng thái: ${productStates[status as keyof typeof productStates] ?? status}`,
                      onRemove: () => {
                        const next = new URLSearchParams(params);
                        next.delete('trang-thai');
                        next.delete('trang');
                        setParams(next);
                      },
                    },
                  ]
                : []),
            ]}
            onClear={() => setParams(clearedFilters())}
            onFilter={(data, options) => {
              const next = clearedFilters();
              if (data.get('q')) next.set('tim', String(data.get('q')).trim());
              if (data.get('status')) next.set('trang-thai', String(data.get('status')));
              setParams(next, options);
            }}
          />
          <QueryContent
            query={list}
            empty={(data) => !data.items.length}
            emptyTitle={
              params.get('tim') || params.get('trang-thai')
                ? 'Chưa tìm thấy sản phẩm'
                : 'Bạn chưa có sản phẩm nào'
            }
            next={
              params.get('tim') || params.get('trang-thai') ? (
                <Button type="button" tone="secondary" onClick={() => setParams(clearedFilters())}>
                  Bỏ lọc để xem tất cả
                </Button>
              ) : (
                <ActionLink to={createLink}>Thêm sản phẩm</ActionLink>
              )
            }
          >
            {({ items }) => (
              <>
                <div
                  className={`${manageStyles.tableWrap} ${manageStyles.desktopOnly}`}
                  role="region"
                  aria-label="Danh sách sản phẩm"
                >
                  <table className={manageStyles.table} aria-label="Danh sách sản phẩm">
                    <thead>
                      <tr>
                        <th scope="col" aria-sort={ariaSort('name')}>
                          <button
                            type="button"
                            className={manageStyles.sortBtn}
                            data-active={sortField === 'name'}
                            onClick={() => toggleSort('name')}
                          >
                            Sản phẩm
                            <span className={manageStyles.sortMark} aria-hidden="true">
                              {sortMark('name')}
                            </span>
                          </button>
                        </th>
                        <th scope="col">Dạng</th>
                        <th scope="col" className={manageStyles.numeric}>
                          Biến thể
                        </th>
                        <th scope="col" aria-sort={ariaSort('stock')}>
                          <button
                            type="button"
                            className={manageStyles.sortBtn}
                            data-active={sortField === 'stock'}
                            onClick={() => toggleSort('stock')}
                          >
                            Tồn theo đơn vị
                            <span className={manageStyles.sortMark} aria-hidden="true">
                              {sortMark('stock')}
                            </span>
                          </button>
                        </th>
                        <th
                          scope="col"
                          className={manageStyles.numeric}
                          aria-sort={ariaSort('price')}
                        >
                          <button
                            type="button"
                            className={`${manageStyles.sortBtn} ${manageStyles.sortBtnRight}`}
                            data-active={sortField === 'price'}
                            onClick={() => toggleSort('price')}
                          >
                            Giá sỉ
                            <span className={manageStyles.sortMark} aria-hidden="true">
                              {sortMark('price')}
                            </span>
                          </button>
                        </th>
                        <th scope="col" className={manageStyles.numeric}>
                          Giá lẻ
                        </th>
                        <th scope="col" aria-sort={ariaSort('status')}>
                          <button
                            type="button"
                            className={manageStyles.sortBtn}
                            data-active={sortField === 'status'}
                            onClick={() => toggleSort('status')}
                          >
                            Trạng thái
                            <span className={manageStyles.sortMark} aria-hidden="true">
                              {sortMark('status')}
                            </span>
                          </button>
                        </th>
                        <th scope="col" className={manageStyles.actionHead}>
                          <span className={manageStyles.srOnly}>Thao tác</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((row) => (
                        <tr key={row.id}>
                          <th scope="row" className={manageStyles.titleCell}>
                            <Link to={editLink(row.id)} className={manageStyles.rowLink}>
                              <span className={styles.tableProduct}>
                                {row.cover && (
                                  <span className={styles.tableThumb}>
                                    <Photo media={row.cover} alt="" ratio="1/1" sizes="44px" />
                                  </span>
                                )}
                                {row.name}
                              </span>
                            </Link>
                          </th>
                          <td>{forms[row.form as keyof typeof forms] ?? row.form}</td>
                          <td className={manageStyles.numeric}>{row.variantCount ?? 0}</td>
                          <td>
                            {row.stock.length
                              ? row.stock.map(({ unit, quantity }) => (
                                  <span key={unit} className={styles.tableMeta}>
                                    {BigInt(quantity).toLocaleString('vi-VN')}{' '}
                                    {unitName[unit] ?? unit}
                                  </span>
                                ))
                              : '—'}
                          </td>
                          <td className={manageStyles.numeric}>
                            {row.wholesaleEnabled === false ? '—' : money(row.referencePrice)}
                          </td>
                          <td className={manageStyles.numeric}>
                            {!row.retailEnabled || row.retailPrice == null
                              ? '—'
                              : money(row.retailPrice)}
                          </td>
                          <td>
                            <ProductStatusBadge item={row} />
                          </td>
                          <td className={manageStyles.actionCell}>
                            <ActionMenu compact context={row.name}>
                              <Link to={editLink(row.id)}>
                                <Icon name="edit" /> Sửa sản phẩm
                              </Link>
                              {row.status === 'visible' && (
                                <Command
                                  endpoint={`${endpoint}/${row.id}/hide`}
                                  icon="eyeOff"
                                  label="Ẩn sản phẩm"
                                />
                              )}
                            </ActionMenu>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className={manageStyles.mobileOnly}>
                  <div className={manageStyles.mobileSortBar}>
                    <label>
                      <span>Sắp xếp</span>
                      <select
                        className={manageStyles.mobileSortSelect}
                        value={sortField}
                        onChange={(e) => toggleSort(e.target.value as SortField)}
                      >
                        <option value="name">Tên sản phẩm</option>
                        <option value="price">Giá bán</option>
                        <option value="stock">Tồn kho</option>
                        <option value="status">Trạng thái</option>
                      </select>
                    </label>
                    <Button type="button" tone="quiet" onClick={() => toggleSort(sortField)}>
                      {sortDir === 'asc' ? 'Tăng dần ↑' : 'Giảm dần ↓'}
                    </Button>
                  </div>
                  <ul className={manageStyles.mobileCards}>
                    {items.map((row) => (
                      <li key={row.id} className={manageStyles.mobileCard}>
                        <div className={manageStyles.mobileThumb}>
                          {row.cover ? (
                            <Photo media={row.cover} alt="" ratio="1/1" sizes="56px" />
                          ) : (
                            <span>Hoa</span>
                          )}
                        </div>
                        <div className={manageStyles.mobileBody}>
                          <Link to={editLink(row.id)} className={manageStyles.mobileTitle}>
                            {row.name}
                          </Link>
                          <p className={manageStyles.mobilePrice}>{formatPriceRange(row)}</p>
                          <p className={manageStyles.mobileMeta}>
                            {forms[row.form as keyof typeof forms] ?? row.form} ·{' '}
                            {row.variantCount ?? 0} phân loại · Tồn {formatStockSummary(row)}
                          </p>
                          <div className={manageStyles.mobileStatus}>
                            <ProductStatusBadge item={row} />
                          </div>
                        </div>
                        <ActionMenu compact context={row.name}>
                          <Link to={editLink(row.id)}>
                            <Icon name="edit" /> Sửa sản phẩm
                          </Link>
                          {row.status === 'visible' && (
                            <Command
                              endpoint={`${endpoint}/${row.id}/hide`}
                              icon="eyeOff"
                              label="Ẩn sản phẩm"
                            />
                          )}
                        </ActionMenu>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            )}
          </QueryContent>
          {list.data && (
            <ListPager
              page={page}
              total={list.data.total}
              onChange={(value) => {
                const next = new URLSearchParams(params);
                next.set('trang', String(value));
                setParams(next);
              }}
            />
          )}
        </section>
      )}
    </Workspace>
  );
}

function ProductEditor({ product }: { product?: ProductDetail }) {
  const [, setParams] = useSearchParams();
  const categories = useWorkspaceQuery<Category[]>('/api/categories');
  return (
    <QueryContent
      query={categories}
      empty={(data) => !data.length}
      emptyTitle="Chưa có phân loại hoa"
      next="Liên hệ Ban quản lý để bổ sung danh mục."
    >
      {(items) => (
        <ProductForm
          categories={items}
          product={product}
          aside={
            product && (
              <section className={styles.panel}>
                <h2>Hiển thị trên triển lãm</h2>
                <p>
                  {productStates[product.status]}, {product.publicBatches} lô công khai
                </p>
                {product.status === 'visible' ? (
                  <div className={styles.actions}>
                    <ActionLink tone="secondary" to={`/hoa/${product.slug}`}>
                      Xem sản phẩm trên triển lãm
                    </ActionLink>
                    <Command
                      endpoint={`${endpoint}/${product.id}/hide`}
                      icon="eyeOff"
                      label="Ẩn sản phẩm"
                    />
                  </div>
                ) : (
                  <>
                    <p>Cần có ảnh và ít nhất một lô đã công bố hoặc đã đóng.</p>
                    <div className={styles.actions}>
                      {product.publicBatches === 0 && (
                        <ActionLink
                          tone="secondary"
                          to={`/quan-ly/lo?tao=1&san-pham=${product.id}`}
                        >
                          Tạo lô hoa mới
                        </ActionLink>
                      )}
                      <Command
                        endpoint={`${endpoint}/${product.id}/show`}
                        icon="eye"
                        label="Hiển thị sản phẩm"
                      />
                      {product.publicBatches === 0 && (
                        <ActionMenu>
                          <Command
                            endpoint={`${endpoint}/${product.id}`}
                            method="DELETE"
                            icon="trash"
                            label="Xóa sản phẩm"
                            danger
                            confirm="Sản phẩm chưa có lô công khai và ảnh của sản phẩm sẽ bị xóa hẳn."
                            after={() => setParams(productListParams, { preventScrollReset: true })}
                          />
                        </ActionMenu>
                      )}
                    </div>
                  </>
                )}
              </section>
            )
          }
        >
          {product && (
            <>
              <section className={styles.panel}>
                <h2>Ảnh sản phẩm</h2>
                <MediaEditor
                  label="Ảnh sản phẩm"
                  ownerId={product.id}
                  ownerType="product"
                  maximum={10}
                  images={product.images}
                />
              </section>
              <section className={styles.panel}>
                <ProductVariantsPanel product={product} />
              </section>
            </>
          )}
        </ProductForm>
      )}
    </QueryContent>
  );
}

interface Draft {
  name: string;
  categoryId: string;
  unit: string;
  referencePrice: number;
  retailPrice: number;
  wholesaleEnabled: boolean;
  retailEnabled: boolean;
  months: number[];
}

function ProductPreview({
  draft,
  categories,
  cover,
  isNew,
}: {
  draft: Draft;
  categories: Category[];
  cover?: Media;
  isNew: boolean;
}) {
  const unit = unitName[draft.unit] ?? draft.unit;
  const category = categories.find((item) => item.id === draft.categoryId)?.name;
  const retail = Number(draft.retailPrice);
  const reference = Number(draft.referencePrice);
  return (
    <section className={manageStyles.preview} aria-label="Xem trước thẻ hoa">
      <article className={catalogStyles.productCard}>
        <div className={catalogStyles.imageLink}>
          {cover ? (
            <Photo media={cover} alt={draft.name || 'Ảnh sản phẩm'} />
          ) : (
            <div className={manageStyles.emptyCover}>
              <Icon name="camera" />
              <span>
                {isNew
                  ? 'Chưa có ảnh — tải ảnh sau khi tạo sản phẩm'
                  : 'Chưa có ảnh — thêm ảnh ở mục Ảnh sản phẩm'}
              </span>
            </div>
          )}
        </div>
        <h3>{draft.name || 'Tên sản phẩm'}</h3>
        {category && <span className={catalogStyles.artisanLink}>{category}</span>}
        <dl className={manageStyles.previewPrices}>
          <div>
            <dt>Giá sỉ</dt>
            <dd>
              {!draft.wholesaleEnabled
                ? 'Chưa bật kênh sỉ'
                : reference > 0
                  ? `${money(reference)} / ${unit}`
                  : 'Chưa nhập'}
            </dd>
          </div>
          <div>
            <dt>Giá lẻ</dt>
            <dd>
              {!draft.retailEnabled
                ? 'Chưa bật bán lẻ'
                : retail > 0
                  ? `${money(retail)} / ${unit}`
                  : 'Chưa nhập'}
            </dd>
          </div>
        </dl>
        {draft.months.length > 0 && <span>Thường có vào tháng {draft.months.join(', ')}</span>}
      </article>
    </section>
  );
}

function ProductForm({
  categories,
  product,
  aside,
  children,
}: {
  categories: Category[];
  product?: ProductDetail;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  const formId = useId();
  const [draft, setDraft] = useState<Draft>(() => ({
    name: product?.name ?? '',
    categoryId: product?.categoryId ?? '',
    unit: product?.unit ?? 'canh',
    referencePrice: product?.referencePrice ?? 0,
    retailPrice: product?.retailEnabled ? (product.retailPrice ?? 0) : 0,
    wholesaleEnabled: product?.wholesaleEnabled ?? true,
    retailEnabled: product?.retailEnabled ?? false,
    months: product?.seasonMonths ?? [],
  }));
  const syncDraft = (form: HTMLFormElement) => {
    const values = new FormData(form);
    const nextWholesale = values.has('wholesaleEnabled');
    const nextRetail = values.has('retailEnabled');
    setDraft({
      name: String(values.get('name') ?? ''),
      categoryId: String(values.get('categoryId') ?? ''),
      unit: String(values.get('unit') ?? ''),
      referencePrice: Number(values.get('referencePrice') ?? 0),
      retailPrice: nextRetail ? Number(values.get('retailPrice') ?? 0) : 0,
      wholesaleEnabled: nextWholesale,
      retailEnabled: nextRetail,
      months: values.getAll('seasonMonths').map(Number),
    });
  };
  const [, setParams] = useSearchParams();
  const [tiers, setTiers] = useState<WholesaleTier[]>(() => product?.wholesaleTiers ?? []);
  const [wholesaleEnabled, setWholesaleEnabled] = useState(product?.wholesaleEnabled ?? true);
  const [retailEnabled, setRetailEnabled] = useState(product?.retailEnabled ?? false);
  const write = useWrite(
    (values: FormData) => {
      const data = Object.fromEntries(
        ['name', 'categoryId', 'form', 'description', 'unit', 'specNote'].map((key) => [
          key,
          String(values.get(key) ?? '').trim() || null,
        ]),
      );
      const rawRetailPrice = values.get('retailPrice');
      const cleanedTiers = tiers
        .filter((t) => Number(t.minQty) >= 1 && Number(t.unitPrice) >= 1)
        .map((t) => ({ minQty: Number(t.minQty), unitPrice: Number(t.unitPrice) }));
      return saveProduct<ProductDetail>(product?.id, {
        ...data,
        referencePrice: Number(values.get('referencePrice')),
        bundleSize: values.get('bundleSize') ? Number(values.get('bundleSize')) : null,
        minWholesaleQty: values.get('minWholesaleQty')
          ? Number(values.get('minWholesaleQty'))
          : null,
        wholesaleEnabled,
        retailEnabled,
        retailPrice: retailEnabled && rawRetailPrice ? Number(rawRetailPrice) : null,
        isSampleBox: values.has('isSampleBox'),
        wholesaleTiers: cleanedTiers.length ? cleanedTiers : null,
        seasonMonths: values.getAll('seasonMonths').map(Number),
        featured: values.has('featured'),
      });
    },
    (saved) => {
      notify.success(product ? 'Đã lưu sản phẩm' : 'Đã tạo sản phẩm mới');
      if (!product)
        setParams(
          (params) => ({ id: saved.id, ...Object.fromEntries(productListParams(params)) }),
          { replace: true },
        );
    },
  );
  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <FormLayout
      aside={
        <>
          <ProductPreview
            draft={draft}
            categories={categories}
            cover={product?.images[0]}
            isNew={!product}
          />
          {aside}
        </>
      }
      actions={
        <Button form={formId} busy={write.isPending} disabled={write.isPending}>
          {write.isPending ? 'Đang lưu…' : product ? 'Lưu sản phẩm' : 'Tạo sản phẩm'}
        </Button>
      }
    >
      <section className={styles.panel}>
        <h2>Thông tin sản phẩm</h2>
        <form
          id={formId}
          onInput={(event) => syncDraft(event.currentTarget)}
          onChange={(event) => syncDraft(event.currentTarget)}
          onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
        >
          <div className={styles.grid}>
            <Control
              {...input}
              label="Tên sản phẩm"
              name="name"
              required
              minLength={3}
              maxLength={120}
              defaultValue={product?.name}
            />
            <Control
              {...input}
              label="Phân loại hoa"
              name="categoryId"
              as="select"
              required
              defaultValue={product?.categoryId ?? ''}
            >
              <option value="">Chọn phân loại</option>
              {categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Control>
            <Control
              {...input}
              label="Dạng sản phẩm"
              name="form"
              as="select"
              required
              defaultValue={product?.form ?? 'cut'}
            >
              {Object.entries(forms).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Control>
            <Control
              {...input}
              label="Đơn vị tính"
              name="unit"
              as="select"
              required
              defaultValue={product?.unit ?? 'canh'}
            >
              {['canh', 'bo', 'chau', 'lang', 'cay', 'hop'].map((unit) => (
                <option key={unit} value={unit}>
                  {unitName[unit]}
                </option>
              ))}
            </Control>
            <div className={styles.full}>
              <Control
                {...input}
                label="Mô tả"
                name="description"
                as="textarea"
                required
                minLength={10}
                maxLength={3000}
                defaultValue={product?.description}
              />
            </div>
            <Control
              {...input}
              label="Quy cách"
              name="specNote"
              maxLength={200}
              defaultValue={product?.specNote}
            />
            {draft.unit === 'bo' && (
              <Control
                {...input}
                label="Số cành mỗi bó"
                name="bundleSize"
                hint="Ví dụ, nhập 12 nếu 1 bó có 12 cành."
                type="number"
                required
                min={1}
                max={1000}
                defaultValue={product?.bundleSize}
              />
            )}
            {product && product.unit !== draft.unit && (
              <p role="status">
                Đổi đơn vị sẽ thay đổi cách đọc giá. Kiểm tra lại giá và quy cách của từng biến thể.
                Tồn kho và đơn đã chốt giữ nguyên.
              </p>
            )}
            <MoneyControl
              {...input}
              label="Giá tham khảo sỉ (đồng)"
              name="referencePrice"
              required
              max={100_000_000}
              defaultValue={product?.referencePrice}
            />
            <Control
              {...input}
              label="Số lượng đặt sỉ tối thiểu"
              name="minWholesaleQty"
              type="number"
              min={1}
              max={1_000_000}
              defaultValue={product?.minWholesaleQty}
            />
            {retailEnabled && (
              <MoneyControl
                {...input}
                label="Giá bán lẻ (đồng)"
                name="retailPrice"
                required={retailEnabled}
                max={100_000_000}
                defaultValue={product?.retailPrice}
              />
            )}
          </div>
          <fieldset>
            <legend>Kênh phân phối &amp; hộp mẫu</legend>
            <div className={styles.actions}>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  name="wholesaleEnabled"
                  checked={wholesaleEnabled}
                  onChange={(event) => setWholesaleEnabled(event.target.checked)}
                />
                Nhận đơn bán sỉ
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  name="retailEnabled"
                  checked={retailEnabled}
                  onChange={(event) => setRetailEnabled(event.target.checked)}
                />
                Hiển thị giá bán lẻ / đặt thử
              </label>
              <label className={styles.check}>
                <input type="checkbox" name="isSampleBox" defaultChecked={product?.isSampleBox} />
                Có hộp mẫu thử. Đánh dấu từng quy cách mẫu bên dưới.
              </label>
            </div>
            {write.fields.wholesaleEnabled && (
              <p role="alert">{write.fields.wholesaleEnabled.join(' ')}</p>
            )}
          </fieldset>
          <fieldset>
            <legend>Bảng giá sỉ theo bậc số lượng</legend>
            {tiers.map((tier, idx) => (
              <div key={idx} className={manageStyles.tier}>
                <label>
                  <span>Từ số lượng</span>
                  <input
                    type="number"
                    min={1}
                    value={tier.minQty}
                    disabled={write.isPending}
                    onChange={(e) => {
                      const minQty = Number(e.target.value) || 1;
                      setTiers((old) =>
                        old.map((row, i) => (i === idx ? { ...row, minQty } : row)),
                      );
                    }}
                  />
                </label>
                <label>
                  <span>Đơn giá (đồng)</span>
                  <input
                    type="number"
                    min={1}
                    value={tier.unitPrice}
                    disabled={write.isPending}
                    onChange={(e) => {
                      const unitPrice = Number(e.target.value) || 1;
                      setTiers((old) =>
                        old.map((row, i) => (i === idx ? { ...row, unitPrice } : row)),
                      );
                    }}
                  />
                </label>
                <Button
                  type="button"
                  tone="dangerQuiet"
                  disabled={write.isPending}
                  onClick={() => setTiers((old) => old.filter((_, i) => i !== idx))}
                >
                  Xóa bậc
                </Button>
              </div>
            ))}
            <Button
              type="button"
              tone="quiet"
              disabled={write.isPending}
              onClick={() =>
                setTiers((old) => [
                  ...old,
                  {
                    minQty: old.length ? old.at(-1)!.minQty + 20 : 20,
                    unitPrice: product?.referencePrice ?? 50000,
                  },
                ])
              }
            >
              Thêm bậc giá sỉ
            </Button>
            {write.fields.wholesaleTiers && (
              <p role="alert">{write.fields.wholesaleTiers.join(' ')}</p>
            )}
          </fieldset>
          <fieldset>
            <legend>Mùa hoa thường có</legend>
            <p>
              Giúp khách tìm hoa theo tháng. Bỏ trống nếu chưa rõ mùa. Khách vẫn có thể đặt ngoài
              mùa khi còn hàng hoặc hỏi vườn về ngày giao sỉ.
            </p>
            <div className={manageStyles.months}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((month) => (
                <label key={month} className={styles.check}>
                  <input
                    type="checkbox"
                    name="seasonMonths"
                    value={month}
                    defaultChecked={product?.seasonMonths.includes(month)}
                  />{' '}
                  Tháng {month}
                </label>
              ))}
            </div>
            {write.fields.seasonMonths && <p role="alert">{write.fields.seasonMonths.join(' ')}</p>}
          </fieldset>
          <label className={styles.check}>
            <input type="checkbox" name="featured" defaultChecked={product?.featured} /> Đề xuất làm
            sản phẩm nổi bật
          </label>
          <Feedback error={write.error} />
        </form>
      </section>
      {children}
    </FormLayout>
  );
}

function variantBody(values: FormData, unit: string) {
  return {
    sku: String(values.get('sku') ?? '').trim(),
    label: String(values.get('label') ?? '').trim(),
    unit: String(values.get('unit') ?? unit),
    bundleSize: values.get('bundleSize') ? Number(values.get('bundleSize')) : null,
    wholesalePrice: values.get('wholesalePrice') ? Number(values.get('wholesalePrice')) : null,
    retailPrice: values.get('retailPrice') ? Number(values.get('retailPrice')) : null,
    isSample: values.has('isSample'),
    stockQty: Number(values.get('stockQty') || 0),
    isActive: values.has('isActive'),
  };
}

function ProductVariantsPanel({ product }: { product: ProductDetail }) {
  const variants = product.variants ?? [];
  // `true` = thêm mới, một biến thể = sửa biến thể đó.
  const [editing, setEditing] = useState<ProductVariant | true | null>(null);
  return (
    <>
      <div className={manageStyles.sectionHead}>
        <h2>Quy cách &amp; biến thể sản phẩm</h2>
        <Button type="button" tone="secondary" onClick={() => setEditing(true)}>
          <Icon name="plus" />
          Thêm biến thể mới
        </Button>
      </div>
      {variants.length > 0 ? (
        <ul className={styles.list}>
          {variants.map((variant) => {
            const unit = unitName[variant.unit] ?? variant.unit;
            const wholesaleText =
              product.wholesaleEnabled === false
                ? 'Chưa bật'
                : variant.wholesalePrice != null
                  ? `${money(variant.wholesalePrice)} / ${unit}`
                  : `${money(product.referencePrice)} / ${unit} (chung)`;
            const retailText = !product.retailEnabled
              ? 'Chưa bật'
              : variant.retailPrice != null
                ? `${money(variant.retailPrice)} / ${unit}`
                : product.retailPrice != null
                  ? `${money(product.retailPrice)} / ${unit} (chung)`
                  : 'Chưa đặt giá';
            return (
              <li key={variant.id} className={manageStyles.variant}>
                <div>
                  <strong>{variant.label}</strong>
                  <span className={styles.meta}>
                    SKU {variant.sku}
                    {variant.isSample && ' · Hộp mẫu'}
                    {!variant.isActive && ' · Đang ẩn'}
                  </span>
                </div>
                <dl className={manageStyles.variantPrices} aria-label="Giá theo kênh">
                  <div>
                    <dt>Sỉ</dt>
                    <dd data-off={product.wholesaleEnabled === false || undefined}>
                      {wholesaleText}
                    </dd>
                  </div>
                  <div>
                    <dt>Lẻ</dt>
                    <dd data-off={!product.retailEnabled || undefined}>{retailText}</dd>
                  </div>
                </dl>
                <span className={manageStyles.variantStock}>
                  Tồn {variant.stockQty.toLocaleString('vi-VN')} {unit}
                </span>
                <div className={manageStyles.variantActions}>
                  <Button type="button" tone="secondary" onClick={() => setEditing(variant)}>
                    Sửa biến thể
                  </Button>
                  <Command
                    endpoint={`${endpoint}/${product.id}/variants/${variant.id}`}
                    method="DELETE"
                    danger
                    label="Xóa biến thể"
                    confirm={`Biến thể "${variant.label}" bị xóa khỏi sản phẩm.`}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty title="Chưa có biến thể nào">Thêm phân loại như Loại 1, Loại 2 hoặc Hộp mẫu.</Empty>
      )}
      <PanelPresence>
        {editing && (
          <VariantDrawer
            product={product}
            variant={editing === true ? undefined : editing}
            onClose={() => setEditing(null)}
          />
        )}
      </PanelPresence>
    </>
  );
}

function VariantDrawer({
  product,
  variant,
  onClose,
}: {
  product: ProductDetail;
  variant?: ProductVariant;
  onClose: () => void;
}) {
  const formId = useId();
  const [unit, setUnit] = useState(variant?.unit ?? product.unit);
  const write = useWrite(
    (values: FormData) =>
      variant
        ? updateProductVariant(product.id, variant.id, {
            ...variantBody(values, product.unit),
            position: variant.position,
          })
        : createProductVariant(product.id, {
            ...variantBody(values, product.unit),
            position: product.variants?.length ?? 0,
          }),
    () => {
      notify.success(variant ? 'Đã lưu biến thể' : 'Đã thêm biến thể');
      onClose();
    },
  );
  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <Drawer
      open
      size="wide"
      title={variant ? `Sửa biến thể ${variant.label}` : 'Thêm biến thể mới'}
      onClose={onClose}
      footer={
        <Button form={formId} busy={write.isPending} disabled={write.isPending}>
          {write.isPending ? 'Đang lưu…' : variant ? 'Lưu biến thể' : 'Thêm biến thể'}
        </Button>
      }
    >
      <form id={formId} onSubmit={(e) => write.submit(e, new FormData(e.currentTarget))}>
        <div className={styles.grid}>
          <Control
            {...input}
            name="sku"
            label="Mã SKU"
            required
            placeholder="VD: L1-60"
            defaultValue={variant?.sku}
          />
          <Control
            {...input}
            name="label"
            label="Nhãn quy cách"
            required
            placeholder="VD: Loại 1, 60 cm, bó 20 cành"
            defaultValue={variant?.label}
          />
          <Control
            {...input}
            name="unit"
            label="Đơn vị"
            as="select"
            value={unit}
            onChange={(event) => setUnit(event.target.value)}
          >
            {['canh', 'bo', 'chau', 'lang', 'cay', 'hop'].map((u) => (
              <option key={u} value={u}>
                {unitName[u]}
              </option>
            ))}
          </Control>
          {unit === 'bo' && (
            <Control
              {...input}
              name="bundleSize"
              label="Số cành mỗi bó"
              type="number"
              min={1}
              max={1000}
              required
              hint="Ví dụ, nhập 12 nếu 1 bó có 12 cành."
              defaultValue={variant?.bundleSize ?? product.bundleSize}
            />
          )}
          {variant && variant.unit !== unit && (
            <p role="status">
              Tồn kho không tự quy đổi. Kiểm tra lại số lượng và giá theo đơn vị mới trước khi lưu.
            </p>
          )}
          <MoneyControl
            {...input}
            name="wholesalePrice"
            label="Giá sỉ (đồng)"
            defaultValue={variant?.wholesalePrice}
          />
          <MoneyControl
            {...input}
            name="retailPrice"
            label="Giá lẻ (đồng)"
            defaultValue={variant?.retailPrice}
          />
          <Control
            {...input}
            name="stockQty"
            label="Số lượng tồn"
            type="number"
            min={0}
            defaultValue={variant?.stockQty ?? 50}
          />
          <label className={styles.check}>
            <input type="checkbox" name="isSample" defaultChecked={variant?.isSample} /> Hộp mẫu thử
          </label>
          <label className={styles.check}>
            <input type="checkbox" name="isActive" defaultChecked={variant?.isActive ?? true} />{' '}
            Đang mở bán
          </label>
        </div>
        <Feedback error={write.error} />
      </form>
    </Drawer>
  );
}
