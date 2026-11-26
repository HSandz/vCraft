import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { apiFetch } from '../../lib/api';
import { dayTimeInVietnam, normalizePhone, unitName } from '../../lib/format';
import { bundleHint } from '../../lib/quantity';
import type { Category, Page } from '../../lib/types';
import { Combobox, type ComboOption } from '../../components/combobox';
import { ActionLink, Button, ConfirmDialog, ErrorState } from '../../components/ui';
import { useSession } from '../auth/api';
import type { Artisan, ArtisanDetail } from '../artisans/api';
import type { ProductDetail } from '../catalog/api';
import { useWorkspaceQuery } from '../workspace/data';
import {
  Command,
  Control,
  Feedback,
  MoneyControl,
  json,
  useWrite,
  type Errors,
} from '../workspace/forms';
import { WorkspaceFileInput } from '../workspace/file-input';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import { buyerRequests, quotePath, type Party, type RequestDetail } from './api';

const units = ['canh', 'bo', 'chau', 'lang'];

/**
 * Mọi nhà vườn đang hoạt động cho ô gợi ý "nhà vườn nhận yêu cầu", lấy từ `GET /api/artisans` (tối đa 48 mỗi
 * trang) theo từng trang. Lọc theo chữ gõ làm ở trình duyệt vì tham số `q` của API phân biệt dấu.
 */
function useArtisanOptions(enabled: boolean) {
  const userId = useSession().data?.user?.id;
  return useQuery({
    queryKey: ['workspace', userId, 'artisan-options'],
    enabled: Boolean(userId) && enabled,
    queryFn: async ({ signal }) => {
      const items: Artisan[] = [];
      for (let page = 1; page <= 10; page += 1) {
        const data = await apiFetch<Page<Artisan>>(`/api/artisans?page=${page}&pageSize=48`, {
          signal,
        });
        items.push(...data.items);
        if (!data.items.length || items.length >= data.total) break;
      }
      return items;
    },
  });
}

export function NewDraft() {
  const [params] = useSearchParams();
  const gardener = params.get('nha-vuon') ?? '';
  const productSlug = params.get('mat-hang') ?? '';
  const referenceId = params.get('san-pham') ?? '';
  const query = useWorkspaceQuery<Category[]>('/api/categories');
  return (
    <Workspace
      title="Tạo yêu cầu báo giá"
      actions={
        <ActionLink to={buyerRequests} quiet>
          Danh sách yêu cầu
        </ActionLink>
      }
    >
      <QueryContent
        query={query}
        empty={(items) => !items.length}
        emptyTitle="Chưa có phân loại hoa"
        next="Quay lại khi danh mục đã được cập nhật."
      >
        {(categories) => (
          <PrefilledDraft
            key={params.toString()}
            categories={categories}
            gardener={gardener}
            productSlug={productSlug}
            referenceId={referenceId}
          />
        )}
      </QueryContent>
    </Workspace>
  );
}

function PrefilledDraft({
  categories,
  gardener,
  productSlug,
  referenceId,
}: {
  categories: Category[];
  gardener: string;
  productSlug: string;
  referenceId: string;
}) {
  const product = useWorkspaceQuery<ProductDetail>(
    `/api/products/${encodeURIComponent(productSlug)}`,
    !!productSlug,
  );
  const garden = useWorkspaceQuery<ArtisanDetail>(
    `/api/artisans/${encodeURIComponent(gardener)}`,
    !!gardener,
  );
  if (productSlug)
    return (
      <QueryContent query={product}>
        {(data) => <DraftForm categories={categories} product={data} target={data.artisan} />}
      </QueryContent>
    );
  if (gardener)
    return (
      <QueryContent query={garden}>
        {(data) => (
          <DraftForm
            categories={categories}
            target={data}
            categorySlug={data.mainCategory?.slug}
            referenceId={referenceId}
          />
        )}
      </QueryContent>
    );
  return <DraftForm categories={categories} referenceId={referenceId} />;
}

export function DraftEditor({ draft }: { draft: RequestDetail }) {
  const query = useWorkspaceQuery<Category[]>('/api/categories');
  return (
    <QueryContent
      query={query}
      empty={(items) => !items.length}
      emptyTitle="Chưa có phân loại hoa"
      next="Quay lại khi danh mục đã được cập nhật."
    >
      {(categories) => <DraftForm key={draft.id} draft={draft} categories={categories} />}
    </QueryContent>
  );
}

function draftData(values: FormData, referenceProductId: string | undefined) {
  const data: Record<string, string | number | null> = {};
  for (const key of [
    'categoryId',
    'title',
    'specification',
    'unit',
    'neededOn',
    'receiveMethod',
    'deliveryAddress',
    'scope',
    'targetArtisanSlug',
    'contactName',
    'contactEmail',
  ]) {
    data[key] = String(values.get(key) ?? '').trim() || null;
  }
  data.contactPhone = normalizePhone(String(values.get('contactPhone') ?? '')) || null;
  data.contactEmail = String(data.contactEmail ?? '').toLowerCase() || null;
  const deadline = String(values.get('bidDeadline') ?? '');
  data.bidDeadline = deadline ? new Date(deadline + ':00+07:00').toISOString() : null;
  const quantity = String(values.get('quantity') ?? '');
  const price = String(values.get('desiredUnitPrice') ?? '');
  data.quantity = quantity ? Number(quantity) : null;
  data.desiredUnitPrice = price ? Number(price) : null;
  data.referenceProductId = referenceProductId || null;
  return data;
}

function DraftForm({
  categories,
  draft,
  product,
  target,
  categorySlug,
  referenceId,
}: {
  categories: Category[];
  draft?: RequestDetail;
  product?: ProductDetail;
  target?: Party;
  categorySlug?: string;
  referenceId?: string;
}) {
  const user = useSession().data?.user;
  const navigate = useNavigate();
  const preferred = draft?.target ?? target;
  const [scope, setScope] = useState(draft?.scope ?? (preferred ? 'targeted' : 'general'));
  const [receiveMethod, setReceiveMethod] = useState(draft?.receiveMethod ?? 'pickup');
  const [category, setCategory] = useState(
    draft?.categoryId ??
      categories.find((item) => item.slug === (product?.category?.slug ?? categorySlug))?.id ??
      '',
  );
  const [targetSlug, setTargetSlug] = useState(preferred?.slug ?? '');
  const [quantity, setQuantity] = useState(String(draft?.quantity ?? ''));
  const [unit, setUnit] = useState(draft?.unit ?? product?.unit ?? 'canh');
  const [created, setCreated] = useState<string>();
  const [localErrors, setLocalErrors] = useState<Errors>({});
  const [savedFiles, setSavedFiles] = useState<File[]>([]);
  const formRef = useRef<HTMLFormElement>(null);
  const [sending, setSending] = useState<FormData | null>(null);
  const gardeners = useArtisanOptions(scope === 'targeted');
  const categoryOptions: ComboOption[] = categories.map((item) => ({
    value: item.id,
    label: item.name,
  }));
  const gardenerOptions: ComboOption[] = [
    ...(preferred ? [{ value: preferred.slug, label: preferred.name }] : []),
    ...(gardeners.data ?? [])
      .filter((item) => item.slug !== preferred?.slug)
      .map((item) => ({ value: item.slug, label: item.name, detail: item.address })),
  ];
  const matching = useWorkspaceQuery<{ count: number }>(
    `${quotePath}/suitable-artisans?categoryId=${encodeURIComponent(category)}`,
    scope === 'general' && !!category,
  );
  const saved = created ?? draft?.id;
  const write = useWrite(
    async ({ values, send }: { values: FormData; send: boolean }) => {
      const data = draftData(values, draft?.referenceProductId ?? product?.id ?? referenceId);
      const item = await apiFetch<RequestDetail>(
        saved ? `${quotePath}/${saved}` : quotePath,
        json(saved ? 'PUT' : 'POST', data),
      );
      setCreated(item.id);
      const files = values
        .getAll('files')
        .filter((entry): entry is File => entry instanceof File && !!entry.size)
        .filter(
          (entry) =>
            !savedFiles.some(
              (file) =>
                file.name === entry.name &&
                file.lastModified === entry.lastModified &&
                file.size === entry.size,
            ),
        );
      if (files.length) {
        const body = new FormData();
        body.set('ownerType', 'quotation-request');
        body.set('ownerId', item.id);
        for (const file of files) body.append('files', file);
        const results = await apiFetch<{
          failed: { index: number; message: string }[];
          saved: unknown[];
        }>('/api/media', { method: 'POST', body });
        if (results.failed.length)
          throw new Error(results.failed.map((failure) => failure.message).join(' '));
        setSavedFiles((old) => [...old, ...files]);
      }
      if (send) await apiFetch(`${quotePath}/${item.id}/send`, json('POST'));
      return { id: item.id, send };
    },
    ({ id, send }) => {
      if (!draft || send)
        navigate(`${buyerRequests}/${id}${send ? '?da-gui=1' : ''}`, { replace: !draft });
    },
  );
  const errors = { ...write.fields, ...localErrors };
  const fields = { errors, disabled: write.isPending };
  const reference = draft?.referenceProduct ?? product;
  const bundleSize = product?.bundleSize ?? draft?.referenceProduct?.bundleSize ?? null;
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const send = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'send';
    const next: Errors = {};
    const files = values
      .getAll('files')
      .filter((entry): entry is File => entry instanceof File && !!entry.size);
    if (files.length + (draft?.images.length ?? 0) > 5)
      next.files = ['Chọn tối đa 5 ảnh cho mỗi yêu cầu.'];
    if (send) {
      const needed: Record<string, string> = {
        categoryId: 'Chọn phân loại hoa.',
        title: 'Nhập tiêu đề.',
        specification: 'Nhập quy cách.',
        quantity: 'Nhập số lượng từ 1.',
        unit: 'Chọn đơn vị tính.',
        neededOn: 'Chọn ngày cần giao.',
        receiveMethod: 'Chọn cách nhận hoa.',
        contactName: 'Nhập tên liên hệ.',
        contactPhone: 'Nhập số điện thoại.',
        contactEmail: 'Nhập email.',
      };
      if (scope === 'targeted') needed.targetArtisanSlug = 'Chọn nhà vườn nhận yêu cầu.';
      if (receiveMethod === 'delivery') needed.deliveryAddress = 'Nhập địa chỉ nhận hoa.';
      for (const [key, msg] of Object.entries(needed))
        if (!String(values.get(key) ?? '').trim()) next[key] = [msg];
      const day = String(values.get('neededOn') ?? '');
      const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
        new Date(),
      );
      if (day && day <= today) next.neededOn = ['Ngày cần giao phải sau hôm nay.'];
      const deadline = String(values.get('bidDeadline') ?? '');
      if (deadline && day && deadline.slice(0, 10) > day)
        next.bidDeadline = ['Hạn nhận chào giá không thể sau ngày cần giao.'];
      // Nút gửi luôn bấm được; lý do chưa gửi được hiện ngay ở ô phân loại, kể cả khi số nhà vườn phù hợp
      // đang tải hoặc tải lỗi (khác với "0 nhà vườn phù hợp").
      if (scope === 'general' && category && !next.categoryId) {
        if (matching.isError)
          next.categoryId = [
            'Chưa đếm được số nhà vườn phù hợp. Bấm “Thử lại” ở dưới rồi gửi lại.',
          ];
        else if (!matching.data)
          next.categoryId = ['Đang đếm nhà vườn phù hợp. Chờ vài giây rồi gửi lại.'];
        else if (matching.data.count === 0)
          next.categoryId = ['Đổi phân loại hoa hoặc gửi chỉ định cho một nhà vườn.'];
      }
    }
    setLocalErrors(next);
    if (Object.keys(next).length) {
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    // Gửi yêu cầu không hoàn tác được (QT-CH-06): chỉ gọi API sau khi người dùng xác nhận trong hộp thoại.
    if (send) setSending(values);
    else write.submit(event, { values, send });
  };

  return (
    <section className={styles.panel}>
      <h2>{draft ? 'Chỉnh sửa bản nháp' : 'Nội dung yêu cầu'}</h2>
      {reference && (
        <p>
          Sản phẩm tham chiếu <Link to={`/hoa/${reference.slug}`}>{reference.name}</Link>
        </p>
      )}
      {errors.referenceProductId?.map((message) => (
        <p role="alert" key={message}>
          {message}
        </p>
      ))}
      <form ref={formRef} onSubmit={submit}>
        <div className={styles.grid}>
          <Combobox
            {...fields}
            name="categoryId"
            label="Phân loại hoa"
            hint="Gõ tên loại hoa, có dấu hoặc không đều được, rồi chọn một gợi ý."
            placeholder="Ví dụ: cuc, hong, lay on"
            options={categoryOptions}
            value={category}
            onValueChange={(value) => {
              setCategory(value);
              setLocalErrors((old) => {
                const next = { ...old };
                delete next.categoryId;
                return next;
              });
            }}
          />
          <Control
            {...fields}
            name="title"
            label="Tiêu đề"
            minLength={5}
            maxLength={150}
            defaultValue={draft?.title ?? product?.name}
          />
          <div className={styles.full}>
            <Control
              {...fields}
              as="textarea"
              name="specification"
              label="Mô tả quy cách"
              minLength={10}
              maxLength={2000}
              defaultValue={draft?.specification ?? product?.specNote}
              hint="Màu, độ nở, chiều dài cành và cách bó."
            />
          </div>
          <Control
            {...fields}
            type="number"
            name="quantity"
            label="Số lượng"
            min={1}
            max={1_000_000}
            defaultValue={draft?.quantity}
            onChange={(event) => setQuantity(event.target.value)}
            hint={
              bundleSize
                ? [bundleHint(Number(quantity), unit, bundleSize), `1 bó = ${bundleSize} cành`]
                    .filter(Boolean)
                    .join(' · ')
                : undefined
            }
            liveHint
          />
          <Control
            {...fields}
            as="select"
            name="unit"
            label="Đơn vị tính"
            defaultValue={unit}
            onChange={(event) => setUnit(event.target.value)}
          >
            {units.map((unit) => (
              <option value={unit} key={unit}>
                {unitName[unit]}
              </option>
            ))}
          </Control>
          <Control
            {...fields}
            type="date"
            name="neededOn"
            label="Ngày cần giao"
            defaultValue={draft?.neededOn}
          />
          <Control
            {...fields}
            type="datetime-local"
            name="bidDeadline"
            label="Hạn nhận chào giá"
            hint="Giờ Việt Nam. Bỏ trống để dùng hạn mặc định."
            defaultValue={dayTimeInVietnam(draft?.bidDeadline)}
          />
          <Control
            {...fields}
            as="select"
            name="receiveMethod"
            label="Hình thức nhận hàng"
            defaultValue={receiveMethod}
            onChange={(event) => setReceiveMethod(event.target.value)}
          >
            <option value="pickup">Nhận tại vườn</option>
            <option value="delivery">Giao tới địa chỉ</option>
          </Control>
          {receiveMethod === 'delivery' && (
            <Control
              {...fields}
              name="deliveryAddress"
              label="Địa chỉ nhận hàng"
              maxLength={255}
              defaultValue={draft?.deliveryAddress}
            />
          )}
          <MoneyControl
            {...fields}
            name="desiredUnitPrice"
            label="Đơn giá mong muốn (đồng)"
            hint="Gõ 3200 hoặc 3.200 đều là 3.200 đồng."
            max={100_000_000}
            defaultValue={draft?.desiredUnitPrice}
          />
          <Control
            {...fields}
            as="select"
            name="scope"
            label="Phạm vi gửi"
            defaultValue={scope}
            onChange={(event) => setScope(event.target.value)}
          >
            <option value="general">Chung · Các nhà vườn phù hợp</option>
            <option value="targeted">Chỉ định một nhà vườn</option>
          </Control>
          {scope === 'targeted' && (
            <>
              <Combobox
                {...fields}
                name="targetArtisanSlug"
                label="Nhà vườn nhận yêu cầu"
                hint="Gõ tên nhà vườn, có dấu hoặc không đều được, rồi chọn một gợi ý."
                placeholder="Ví dụ: ba, nguyen"
                options={gardenerOptions}
                value={targetSlug}
                onValueChange={setTargetSlug}
              />
              {gardeners.isPending && <p role="status">Đang tải danh sách nhà vườn…</p>}
              {gardeners.isError && (
                <ErrorState error={gardeners.error} retry={() => void gardeners.refetch()} />
              )}
            </>
          )}
          {scope === 'general' && category && (
            <div className={styles.full}>
              {matching.isPending && <p role="status">Đang đếm nhà vườn phù hợp…</p>}
              {matching.isError && (
                <ErrorState error={matching.error} retry={() => void matching.refetch()} />
              )}
              {matching.data && (
                <p role="status">
                  {matching.data.count} nhà vườn phù hợp
                  {matching.data.count === 0 ? ' · Hãy đổi loại hoa hoặc gửi chỉ định.' : ''}
                </p>
              )}
            </div>
          )}
          <Control
            {...fields}
            name="contactName"
            label="Tên liên hệ"
            autoComplete="name"
            defaultValue={draft?.contact.name ?? user?.fullName}
            maxLength={120}
          />
          <Control
            {...fields}
            type="tel"
            name="contactPhone"
            label="Số điện thoại liên hệ"
            autoComplete="tel"
            defaultValue={draft?.contact.phone ?? user?.phone}
          />
          <Control
            {...fields}
            type="email"
            name="contactEmail"
            label="Email liên hệ"
            autoComplete="email"
            defaultValue={draft?.contact.email ?? user?.email}
          />
          <div className={styles.full}>
            <WorkspaceFileInput
              label="Ảnh tham khảo (tối đa 5 ảnh)"
              errors={errors}
              disabled={write.isPending}
            />
          </div>
        </div>
        <Feedback
          error={write.error}
          success={write.isSuccess && draft ? 'Đã lưu nháp.' : undefined}
        />
        <div className={styles.actions}>
          <Button tone="secondary" value="draft" formNoValidate disabled={write.isPending}>
            {write.isPending ? 'Đang lưu…' : 'Lưu nháp'}
          </Button>
          <Button value="send" disabled={write.isPending}>
            Gửi yêu cầu báo giá
          </Button>
        </div>
      </form>
      <ConfirmDialog
        open={sending !== null}
        title="Gửi yêu cầu báo giá?"
        confirmLabel="Gửi yêu cầu"
        onClose={() => setSending(null)}
        onConfirm={() => {
          const values = sending;
          setSending(null);
          if (values) write.run(formRef.current, { values, send: true });
        }}
      >
        <p>
          {scope === 'targeted'
            ? 'Yêu cầu được gửi tới nhà vườn bạn chọn'
            : 'Yêu cầu được gửi tới các nhà vườn phù hợp'}{' '}
          và không sửa được nội dung nữa; bạn chỉ có thể hủy hoặc sao chép thành bản nháp mới.
        </p>
      </ConfirmDialog>
      {draft && (
        <Command
          endpoint={`${quotePath}/${draft.id}`}
          method="DELETE"
          label="Xóa bản nháp"
          danger
          confirm="Bản nháp bị xóa và không khôi phục được."
          after={() => navigate(buyerRequests)}
        />
      )}
    </section>
  );
}
