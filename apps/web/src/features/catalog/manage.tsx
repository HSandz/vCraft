import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Disclosure } from '../../components/disclosure';
import { ActionLink, Button, Photo, StatusPill } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { money, unitName } from '../../lib/format';
import type { Category, Media, Page } from '../../lib/types';
import {
  createProductVariant,
  updateProductVariant,
  type Product,
  type ProductVariant,
  type WholesaleTier,
} from './api';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, MoneyControl, json, useWrite } from '../workspace/forms';
import { DataTable } from '../workspace/data-table';
import { QueryContent, Workspace } from '../workspace/layout';
import { MediaEditor } from '../workspace/media';
import styles from '../workspace/workspace.module.css';
import { ActionMenu } from '../workspace/action-menu';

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
  const filter = new URLSearchParams({ page: String(page) });
  if (status) filter.set('status', status);
  if (q) filter.set('q', q);
  const list = useWorkspaceQuery<Page<ManagedProductRow>>(
    `${endpoint}?${filter}`,
    !create && !selected,
  );
  const item = useWorkspaceQuery<ProductDetail>(`${endpoint}/${selected ?? ''}`, Boolean(selected));
  return (
    <Workspace
      title={
        create
          ? 'Tạo sản phẩm'
          : selected
            ? item.data?.name || 'Chi tiết sản phẩm'
            : 'Sản phẩm của nhà vườn'
      }
      back={create || selected ? { to: route, label: 'Danh sách sản phẩm' } : undefined}
      actions={
        create || selected ? undefined : <ActionLink to={route + '?tao=1'}>Tạo sản phẩm</ActionLink>
      }
    >
      {create ? (
        <ProductEditor />
      ) : selected ? (
        <QueryContent query={item}>
          {(product) => <ProductEditor key={product.id} product={product} />}
        </QueryContent>
      ) : (
        <section className={styles.panel}>
          <h2>Danh sách sản phẩm</h2>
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
            onClear={() => setParams(new URLSearchParams())}
            onFilter={(data, options) => {
              const next = new URLSearchParams();
              if (data.get('q')) next.set('tim', String(data.get('q')).trim());
              if (data.get('status')) next.set('trang-thai', String(data.get('status')));
              setParams(next, options);
            }}
          />
          <QueryContent
            query={list}
            empty={(data) => !data.items.length}
            emptyTitle="Chưa tìm thấy sản phẩm"
            next={<Link to={route + '?tao=1'}>Thêm sản phẩm</Link>}
          >
            {({ items }) => (
              <DataTable
                label="Danh sách sản phẩm"
                rows={items}
                rowKey={(item) => item.id}
                rowHref={(item) => `${route}?id=${item.id}`}
                columns={[
                  {
                    key: 'name',
                    header: 'Sản phẩm',
                    title: true,
                    cell: (item) => (
                      <span className={styles.tableProduct}>
                        {item.cover && (
                          <span className={styles.tableThumb}>
                            <Photo media={item.cover} alt="" ratio="1/1" sizes="44px" />
                          </span>
                        )}
                        {item.name}
                      </span>
                    ),
                  },
                  {
                    key: 'form',
                    header: 'Dạng',
                    cell: (item) => forms[item.form as keyof typeof forms] ?? item.form,
                  },
                  {
                    key: 'variants',
                    header: 'Biến thể',
                    numeric: true,
                    cell: (item) => item.variantCount ?? 0,
                  },
                  {
                    key: 'stock',
                    header: 'Tồn theo đơn vị',
                    cell: (item) =>
                      item.stock.length
                        ? item.stock.map(({ unit, quantity }) => (
                            <span key={unit} className={styles.tableMeta}>
                              {BigInt(quantity).toLocaleString('vi-VN')} {unitName[unit] ?? unit}
                            </span>
                          ))
                        : '—',
                  },
                  {
                    key: 'wholesale',
                    header: 'Giá sỉ',
                    numeric: true,
                    cell: (item) =>
                      item.wholesaleEnabled === false ? '—' : money(item.referencePrice),
                  },
                  {
                    key: 'retail',
                    header: 'Giá lẻ',
                    numeric: true,
                    cell: (item) =>
                      !item.retailEnabled || item.retailPrice == null
                        ? '—'
                        : money(item.retailPrice),
                  },
                  {
                    key: 'status',
                    header: 'Trạng thái',
                    cell: (item) => (
                      <StatusPill status={item.status} label={productStates[item.status]} />
                    ),
                  },
                ]}
                rowActions={(item) => (
                  <ActionMenu compact context={item.name}>
                    <Link to={`${route}?id=${item.id}`}>Sửa sản phẩm</Link>
                    {item.status === 'visible' && (
                      <Command endpoint={`${endpoint}/${item.id}/hide`} label="Ẩn sản phẩm" />
                    )}
                  </ActionMenu>
                )}
              />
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
    <>
      <section className={styles.panel}>
        <h2>Thông tin sản phẩm</h2>
        <QueryContent
          query={categories}
          empty={(data) => !data.length}
          emptyTitle="Chưa có phân loại hoa"
          next="Liên hệ Ban quản lý để bổ sung danh mục."
        >
          {(items) => <ProductForm categories={items} product={product} />}
        </QueryContent>
      </section>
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
            <h2>Quy cách &amp; biến thể sản phẩm</h2>
            <ProductVariantsPanel product={product} />
          </section>
          <section className={styles.panel}>
            <h2>Hiển thị trên triển lãm</h2>
            <p>
              {productStates[product.status]} · {product.publicBatches} lô công khai
            </p>
            {product.status === 'visible' ? (
              <>
                <Link to={`/hoa/${product.slug}`}>Xem sản phẩm trên triển lãm</Link>
                <Command endpoint={`${endpoint}/${product.id}/hide`} label="Ẩn sản phẩm" />
              </>
            ) : (
              <>
                <p>Cần có ảnh và ít nhất một lô đã công bố hoặc đã đóng.</p>
                {product.publicBatches === 0 && (
                  <p>
                    <Link to="/quan-ly/lo?tao=1">Tạo lô hoa mới</Link>
                  </p>
                )}
                <div className={styles.actions}>
                  <Command endpoint={`${endpoint}/${product.id}/show`} label="Hiển thị sản phẩm" />
                  {product.publicBatches === 0 && (
                    <ActionMenu>
                      <Command
                        endpoint={`${endpoint}/${product.id}`}
                        method="DELETE"
                        label="Xóa sản phẩm"
                        danger
                        confirm="Sản phẩm chưa có lô công khai và ảnh của sản phẩm sẽ bị xóa hẳn."
                        after={(_, notice) =>
                          setParams({}, { preventScrollReset: true, state: { notice } })
                        }
                      />
                    </ActionMenu>
                  )}
                </div>
              </>
            )}
          </section>
        </>
      )}
    </>
  );
}

function ProductForm({ categories, product }: { categories: Category[]; product?: ProductDetail }) {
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
      return apiFetch<ProductDetail>(
        product ? `${endpoint}/${product.id}` : endpoint,
        json(product ? 'PUT' : 'POST', {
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
        }),
      );
    },
    (saved) => {
      if (!product) setParams({ id: saved.id }, { replace: true });
    },
  );
  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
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
        <Control
          {...input}
          label="Số cành mỗi bó"
          name="bundleSize"
          type="number"
          min={1}
          max={1000}
          defaultValue={product?.bundleSize}
        />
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
          <div key={idx} className={styles.grid}>
            <label>
              <span>Từ số lượng</span>
              <input
                type="number"
                min={1}
                value={tier.minQty}
                disabled={write.isPending}
                onChange={(e) => {
                  const minQty = Number(e.target.value) || 1;
                  setTiers((old) => old.map((row, i) => (i === idx ? { ...row, minQty } : row)));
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
                  setTiers((old) => old.map((row, i) => (i === idx ? { ...row, unitPrice } : row)));
                }}
              />
            </label>
            <Button
              type="button"
              tone="quiet"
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
        {write.fields.wholesaleTiers && <p role="alert">{write.fields.wholesaleTiers.join(' ')}</p>}
      </fieldset>
      <fieldset>
        <legend>Tháng có hoa</legend>
        <div className={styles.actions}>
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
        <input type="checkbox" name="featured" defaultChecked={product?.featured} /> Đề xuất làm sản
        phẩm nổi bật
      </label>
      <Feedback error={write.error} success={write.isSuccess ? 'Đã lưu sản phẩm.' : undefined} />
      <Button disabled={write.isPending}>
        {write.isPending ? 'Đang lưu…' : product ? 'Lưu sản phẩm' : 'Tạo sản phẩm'}
      </Button>
    </form>
  );
}

function ProductVariantsPanel({ product }: { product: ProductDetail }) {
  const variants = product.variants ?? [];
  const createWrite = useWrite((values: FormData) =>
    createProductVariant(product.id, {
      sku: String(values.get('sku') ?? '').trim(),
      label: String(values.get('label') ?? '').trim(),
      unit: String(values.get('unit') ?? product.unit),
      bundleSize: values.get('bundleSize') ? Number(values.get('bundleSize')) : null,
      wholesalePrice: values.get('wholesalePrice') ? Number(values.get('wholesalePrice')) : null,
      retailPrice: values.get('retailPrice') ? Number(values.get('retailPrice')) : null,
      isSample: values.has('isSample'),
      stockQty: Number(values.get('stockQty') || 0),
      isActive: values.has('isActive'),
      position: variants.length,
    }),
  );
  const [editing, setEditing] = useState<string | null>(null);
  const editWrite = useWrite(
    ({ variantId, values }: { variantId: string; values: FormData }) =>
      updateProductVariant(product.id, variantId, {
        sku: String(values.get('sku') ?? '').trim(),
        label: String(values.get('label') ?? '').trim(),
        unit: String(values.get('unit') ?? product.unit),
        bundleSize: values.get('bundleSize') ? Number(values.get('bundleSize')) : null,
        wholesalePrice: values.get('wholesalePrice') ? Number(values.get('wholesalePrice')) : null,
        retailPrice: values.get('retailPrice') ? Number(values.get('retailPrice')) : null,
        isSample: values.has('isSample'),
        stockQty: Number(values.get('stockQty') || 0),
        isActive: values.has('isActive'),
        position: Number(values.get('position') || 0),
      }),
    () => setEditing(null),
  );

  return (
    <>
      {variants.length > 0 ? (
        <ul className={styles.list}>
          {variants.map((variant) => (
            <li key={variant.id}>
              <div>
                <strong>{variant.label}</strong> · SKU {variant.sku} ·{' '}
                {variant.wholesalePrice
                  ? money(variant.wholesalePrice)
                  : money(product.referencePrice)}{' '}
                / {unitName[variant.unit] ?? variant.unit} · Tồn{' '}
                {variant.stockQty.toLocaleString('vi-VN')}
                {!variant.isActive && ' · Đang ẩn'}
              </div>
              <div className={styles.actions}>
                <Button
                  type="button"
                  tone="quiet"
                  onClick={() => setEditing(editing === variant.id ? null : variant.id)}
                >
                  {editing === variant.id ? 'Đóng' : 'Sửa biến thể'}
                </Button>
                <Command
                  endpoint={`${endpoint}/${product.id}/variants/${variant.id}`}
                  method="DELETE"
                  danger
                  label="Xóa biến thể"
                  confirm={`Biến thể "${variant.label}" bị xóa khỏi sản phẩm.`}
                />
              </div>
              {editing === variant.id && (
                <form
                  onSubmit={(e) =>
                    editWrite.submit(e, {
                      variantId: variant.id,
                      values: new FormData(e.currentTarget),
                    })
                  }
                >
                  <input type="hidden" name="position" value={variant.position} />
                  <div className={styles.grid}>
                    <Control
                      errors={editWrite.fields}
                      disabled={editWrite.isPending}
                      name="sku"
                      label="SKU"
                      required
                      defaultValue={variant.sku}
                    />
                    <Control
                      errors={editWrite.fields}
                      disabled={editWrite.isPending}
                      name="label"
                      label="Nhãn phân loại"
                      required
                      defaultValue={variant.label}
                    />
                    <Control
                      errors={editWrite.fields}
                      disabled={editWrite.isPending}
                      name="unit"
                      label="Đơn vị"
                      as="select"
                      defaultValue={variant.unit}
                    >
                      {['canh', 'bo', 'chau', 'lang', 'cay', 'hop'].map((u) => (
                        <option key={u} value={u}>
                          {unitName[u]}
                        </option>
                      ))}
                    </Control>
                    <Control
                      errors={editWrite.fields}
                      disabled={editWrite.isPending}
                      name="stockQty"
                      label="Tồn kho"
                      type="number"
                      min={0}
                      defaultValue={variant.stockQty}
                    />
                    <MoneyControl
                      errors={editWrite.fields}
                      disabled={editWrite.isPending}
                      name="wholesalePrice"
                      label="Giá sỉ"
                      defaultValue={variant.wholesalePrice}
                    />
                    <MoneyControl
                      errors={editWrite.fields}
                      disabled={editWrite.isPending}
                      name="retailPrice"
                      label="Giá lẻ"
                      defaultValue={variant.retailPrice}
                    />
                    <label className={styles.check}>
                      <input type="checkbox" name="isSample" defaultChecked={variant.isSample} />{' '}
                      Hộp mẫu thử
                    </label>
                    <label className={styles.check}>
                      <input type="checkbox" name="isActive" defaultChecked={variant.isActive} />
                      Đang mở bán
                    </label>
                  </div>
                  <Feedback error={editWrite.error} />
                  <Button disabled={editWrite.isPending}>Lưu biến thể</Button>
                </form>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>Chưa có biến thể nào. Thêm phân loại như Loại 1, Loại 2 hoặc Hộp mẫu bên dưới.</p>
      )}
      <Disclosure summary="Thêm biến thể mới">
        <form onSubmit={(e) => createWrite.submit(e, new FormData(e.currentTarget))}>
          <div className={styles.grid}>
            <Control
              errors={createWrite.fields}
              disabled={createWrite.isPending}
              name="sku"
              label="Mã SKU"
              required
              placeholder="VD: L1-60"
            />
            <Control
              errors={createWrite.fields}
              disabled={createWrite.isPending}
              name="label"
              label="Nhãn quy cách"
              required
              placeholder="VD: Loại 1 · 60 cm · Bó 20 cành"
            />
            <Control
              errors={createWrite.fields}
              disabled={createWrite.isPending}
              name="unit"
              label="Đơn vị"
              as="select"
              defaultValue={product.unit}
            >
              {['canh', 'bo', 'chau', 'lang', 'cay', 'hop'].map((u) => (
                <option key={u} value={u}>
                  {unitName[u]}
                </option>
              ))}
            </Control>
            <Control
              errors={createWrite.fields}
              disabled={createWrite.isPending}
              name="bundleSize"
              label="Số cành / bó"
              type="number"
              min={1}
            />
            <MoneyControl
              errors={createWrite.fields}
              disabled={createWrite.isPending}
              name="wholesalePrice"
              label="Giá sỉ (đồng)"
            />
            <MoneyControl
              errors={createWrite.fields}
              disabled={createWrite.isPending}
              name="retailPrice"
              label="Giá lẻ (đồng)"
            />
            <Control
              errors={createWrite.fields}
              disabled={createWrite.isPending}
              name="stockQty"
              label="Số lượng tồn"
              type="number"
              min={0}
              defaultValue={50}
            />
            <label className={styles.check}>
              <input type="checkbox" name="isSample" /> Hộp mẫu thử
            </label>
            <label className={styles.check}>
              <input type="checkbox" name="isActive" defaultChecked />
              Mở bán ngay
            </label>
          </div>
          <Feedback
            error={createWrite.error}
            success={createWrite.isSuccess ? 'Đã thêm biến thể.' : undefined}
          />
          <Button disabled={createWrite.isPending}>
            {createWrite.isPending ? 'Đang thêm…' : 'Thêm biến thể'}
          </Button>
        </form>
      </Disclosure>
    </>
  );
}
