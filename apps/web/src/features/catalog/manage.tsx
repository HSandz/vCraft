import { Link, useSearchParams } from 'react-router';
import { PriceTag } from '../../components/design';
import { ActionLink, Button, ListRow, StatusPill } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { unitName } from '../../lib/format';
import type { Category, Media, Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, MoneyControl, json, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import { MediaEditor } from '../workspace/media';
import styles from '../workspace/workspace.module.css';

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
interface ProductDetail extends ProductSummary {
  categoryId: string;
  form: string;
  description: string;
  bundleSize: number | null;
  specNote: string | null;
  minWholesaleQty: number | null;
  seasonMonths: number[];
  featured: boolean;
  images: Media[];
  publicBatches: number;
}

export function MyProductsPage() {
  return (
    <Protected roles={['artisan']} active>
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
  const list = useWorkspaceQuery<Page<ProductSummary>>(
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
      actions={
        <ActionLink
          to={create || selected ? route : route + '?tao=1'}
          quiet={!!(create || selected)}
        >
          {create || selected ? 'Danh sách sản phẩm' : 'Tạo sản phẩm'}
        </ActionLink>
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
              <ul className={styles.rowList}>
                {items.map((product) => (
                  <ListRow
                    key={product.id}
                    to={`${route}?id=${product.id}`}
                    title={product.name}
                    statuses={
                      <StatusPill status={product.status} label={productStates[product.status]} />
                    }
                    right={
                      <PriceTag
                        price={product.referencePrice}
                        unit={unitName[product.unit] ?? product.unit}
                      />
                    }
                  />
                ))}
              </ul>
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
                    <Command
                      endpoint={`${endpoint}/${product.id}`}
                      method="DELETE"
                      label="Xóa sản phẩm"
                      danger
                      confirm="Sản phẩm chưa có lô công khai và ảnh của sản phẩm sẽ bị xóa hẳn."
                      after={() => setParams({}, { preventScrollReset: true })}
                    />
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
  const write = useWrite(
    (values: FormData) => {
      const data = Object.fromEntries(
        ['name', 'categoryId', 'form', 'description', 'unit', 'specNote'].map((key) => [
          key,
          String(values.get(key) ?? '').trim() || null,
        ]),
      );
      return apiFetch<ProductDetail>(
        product ? `${endpoint}/${product.id}` : endpoint,
        json(product ? 'PUT' : 'POST', {
          ...data,
          referencePrice: Number(values.get('referencePrice')),
          bundleSize: values.get('bundleSize') ? Number(values.get('bundleSize')) : null,
          minWholesaleQty: values.get('minWholesaleQty')
            ? Number(values.get('minWholesaleQty'))
            : null,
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
          {['canh', 'bo', 'chau', 'lang'].map((unit) => (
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
          label="Giá tham khảo (đồng)"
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
      </div>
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
