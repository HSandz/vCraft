import type { SamplePrefill } from '../retail/api';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { apiFetch } from '../../lib/api';
import { dayTimeInVietnam, normalizePhone, unitName } from '../../lib/format';
import { bundleHint } from '../../lib/quantity';
import type { Category } from '../../lib/types';
import { Combobox, type ComboOption } from '../../components/combobox';
import { Button, ConfirmDialog, ErrorState, Notice } from '../../components/ui';
import { addressKey, getAddresses, useSession } from '../auth/api';
import type { ArtisanDetail } from '../artisans/api';
import { useArtisanOptions } from '../artisans/options';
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
import {
  buyerRequests,
  ownFarmError,
  quotePath,
  type Party,
  type RequestDetail,
  type RfqLine,
} from './api';

const units = ['canh', 'bo', 'chau', 'lang', 'cay', 'hop'];

export function NewDraft() {
  const [params] = useSearchParams();
  const gardener = params.get('nha-vuon') ?? '';
  const productSlug = params.get('mat-hang') ?? '';
  const referenceId = params.get('san-pham') ?? '';
  const sampleId = params.get('tu-don-mau') ?? '';
  const sample = useWorkspaceQuery<SamplePrefill>(
    `/api/retail-orders/${encodeURIComponent(sampleId)}/sample-rfq` +
      (params.get('dong') ? '?line=' + encodeURIComponent(params.get('dong')!) : ''),
    !!sampleId,
  );
  const query = useWorkspaceQuery<Category[]>('/api/categories');
  return (
    <Workspace title="Tạo yêu cầu báo giá" back={{ to: buyerRequests, label: 'Danh sách yêu cầu' }}>
      <QueryContent
        query={query}
        empty={(items) => !items.length}
        emptyTitle="Chưa có phân loại hoa"
        next="Quay lại khi danh mục đã được cập nhật."
      >
        {(categories) =>
          sampleId ? (
            <QueryContent query={sample}>
              {(data) => (
                <DraftForm
                  key={sampleId}
                  categories={categories}
                  sample={data}
                  target={{ slug: data.farmSlug, name: data.farmName }}
                  referenceId={data.productId}
                />
              )}
            </QueryContent>
          ) : (
            <PrefilledDraft
              key={params.toString()}
              categories={categories}
              gardener={gardener}
              productSlug={productSlug}
              referenceId={referenceId}
            />
          )
        }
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
    'deliveryTimeSlot',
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
  sample,
}: {
  categories: Category[];
  sample?: SamplePrefill;
  draft?: RequestDetail;
  product?: ProductDetail;
  target?: Party;
  categorySlug?: string;
  referenceId?: string;
}) {
  const [params] = useSearchParams();
  const grade = product?.variants?.find((v) => v.id === params.get('quy-cach'));
  const user = useSession().data?.user;
  const navigate = useNavigate();
  const addresses = useQuery({
    queryKey: addressKey(user?.id),
    queryFn: getAddresses,
    enabled: Boolean(user) && !draft,
  });
  const defaultAddress = addresses.data?.find((address) => address.isDefault);
  const addressText = defaultAddress
    ? [defaultAddress.address, defaultAddress.ward, defaultAddress.district]
        .join(', ')
        .slice(0, 255)
    : undefined;
  const own = user?.farm?.slug;
  const candidate = draft?.target ?? target;
  const preferred = candidate?.slug === own ? undefined : candidate;
  const [scope, setScope] = useState(draft?.scope ?? (preferred ? 'targeted' : 'general'));
  const [receiveMethod, setReceiveMethod] = useState(draft?.receiveMethod ?? 'pickup');
  const [category, setCategory] = useState(
    draft?.categoryId ??
      sample?.categoryId ??
      categories.find((item) => item.slug === (product?.category?.slug ?? categorySlug))?.id ??
      '',
  );
  const [targetSlug, setTargetSlug] = useState(preferred?.slug ?? '');
  const [additionalFarms, setAdditionalFarms] = useState<ComboOption[]>(
    () =>
      draft?.targetFarms?.slice(1).map((farm) => ({ value: farm.slug, label: farm.name })) ?? [],
  );
  const [additionalFarm, selectAdditionalFarm] = useState('');
  const [quantity, setQuantity] = useState(String(draft?.quantity ?? ''));
  const [unit, setUnit] = useState(
    draft?.unit ?? sample?.unit ?? grade?.unit ?? product?.unit ?? 'canh',
  );
  const [extras, setExtras] = useState<Partial<RfqLine>[]>(() => draft?.lineItems?.slice(1) ?? []);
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
    ...gardeners.options.filter((item) => item.value !== preferred?.slug),
  ].filter((item) => item.value !== user?.farm?.slug);
  const matching = useWorkspaceQuery<{ count: number }>(
    `${quotePath}/suitable-artisans?categoryId=${encodeURIComponent(category)}`,
    scope === 'general' && !!category,
  );
  const saved = created ?? draft?.id;
  const write = useWrite(
    async ({ values, send }: { values: FormData; send: boolean }) => {
      const data = draftData(values, draft?.referenceProductId ?? product?.id ?? referenceId);
      const lineItems =
        extras.length ||
        (draft?.lineItems?.length ?? 0) > 1 ||
        draft?.lineItems?.[0]?.variantId ||
        sample?.variantId
          ? [
              {
                categoryId: data.categoryId,
                productId: data.referenceProductId ?? null,
                variantId: draft?.lineItems?.[0]?.variantId ?? sample?.variantId ?? null,
                title: data.title,
                quantity: data.quantity,
                unit: data.unit,
                specNote: data.specification,
              },
              ...extras.map((line, index) => ({
                categoryId: values.get(`category-${index}`),
                title: values.get(`title-${index}`),
                quantity: Number(values.get(`quantity-${index}`)),
                unit: values.get(`unit-${index}`),
                specNote: values.get(`spec-${index}`),
                productId: line.productId ?? null,
                variantId: line.variantId ?? null,
              })),
            ]
          : undefined;
      const targetArtisanSlugs =
        scope === 'targeted' && targetSlug && additionalFarms.length
          ? [targetSlug, ...additionalFarms.map((farm) => farm.value)]
          : undefined;
      const item = await apiFetch<RequestDetail>(
        saved ? `${quotePath}/${saved}` : quotePath,
        json(saved ? 'PUT' : 'POST', {
          ...data,
          ...(lineItems ? { lineItems } : {}),
          ...(targetArtisanSlugs ? { targetArtisanSlugs } : {}),
        }),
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
  const bundleSize =
    grade?.bundleSize ?? product?.bundleSize ?? draft?.referenceProduct?.bundleSize ?? null;
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const send = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'send';
    const next: Errors = {};
    const files = values
      .getAll('files')
      .filter((entry): entry is File => entry instanceof File && !!entry.size);
    if (files.length + (draft?.images.length ?? 0) > 10)
      next.files = ['Chọn tối đa 10 ảnh cho mỗi yêu cầu.'];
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
      if (receiveMethod !== 'pickup') needed.deliveryAddress = 'Nhập địa chỉ nhận hoa.';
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
            defaultValue={draft?.title ?? sample?.title ?? product?.name}
          />
          <div className={styles.full}>
            <Control
              {...fields}
              as="textarea"
              name="specification"
              label="Mô tả quy cách"
              minLength={10}
              maxLength={2000}
              defaultValue={
                draft?.specification ??
                [grade?.label, product?.specNote].filter(Boolean).join(' · ')
              }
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
            as="select"
            name="receiveMethod"
            label="Hình thức nhận hàng"
            defaultValue={receiveMethod}
            onChange={(event) => setReceiveMethod(event.target.value)}
          >
            <option value="pickup">Nhận tại vườn</option>
            <option value="delivery">Giao tới địa chỉ</option>
            <option value="farm_delivery">Nhà vườn giao</option>
            <option value="cooperative_cold_truck">Xe lạnh hợp tác xã</option>
            <option value="3pl">Đơn vị vận chuyển</option>
          </Control>
          {receiveMethod !== 'pickup' && !addresses.isLoading && (
            <Control
              {...fields}
              name="deliveryAddress"
              label="Địa chỉ nhận hàng"
              maxLength={255}
              defaultValue={draft?.deliveryAddress ?? addressText}
            />
          )}
          <Control
            {...fields}
            as="select"
            name="deliveryTimeSlot"
            label="Khung giờ nhận ưu tiên"
            defaultValue={draft?.deliveryTimeSlot}
          >
            <option value="">Chưa chọn</option>
            {['04:00-07:00', '08:00-11:00', '14:00-17:00', '18:00-21:00'].map((slot) => (
              <option key={slot}>{slot}</option>
            ))}
          </Control>
          {extras.map((line, i) => (
            <fieldset className={styles.full} key={line.id || i}>
              <legend>Dòng hoa {i + 2}</legend>
              <Control
                {...fields}
                as="select"
                name={`category-${i}`}
                required
                label="Phân loại hoa"
                defaultValue={line.categoryId}
              >
                <option value="">Chọn phân loại</option>
                {categories.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
              </Control>
              <Control
                {...fields}
                name={`title-${i}`}
                label="Tên hoa"
                required
                maxLength={150}
                defaultValue={line.title}
              />
              <Control
                {...fields}
                type="number"
                name={`quantity-${i}`}
                label="Số lượng"
                required
                min={1}
                max={1_000_000}
                defaultValue={line.quantity}
              />
              <Control
                {...fields}
                as="select"
                name={`unit-${i}`}
                label="Đơn vị tính"
                defaultValue={line.unit ?? 'canh'}
              >
                {units.map((key) => (
                  <option key={key} value={key}>
                    {unitName[key]}
                  </option>
                ))}
              </Control>
              <Control
                {...fields}
                name={`spec-${i}`}
                label="Quy cách dòng hoa"
                maxLength={2000}
                defaultValue={line.specNote}
              />
              <Button
                type="button"
                tone="secondary"
                onClick={() => setExtras((items) => items.filter((_, index) => index !== i))}
              >
                Bỏ dòng hoa này
              </Button>
            </fieldset>
          ))}
          <div className={styles.full}>
            <Button
              type="button"
              tone="secondary"
              disabled={extras.length >= 19 || write.isPending}
              onClick={() => setExtras((items) => [...items, { id: crypto.randomUUID() }])}
            >
              Thêm dòng hoa
            </Button>
          </div>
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
                onSearchChange={gardeners.setText}
              />
              {additionalFarms.length > 0 && (
                <ul>
                  {additionalFarms.map((farm) => (
                    <li key={farm.value}>
                      {farm.label}{' '}
                      <Button
                        type="button"
                        tone="quiet"
                        onClick={() =>
                          setAdditionalFarms((items) =>
                            items.filter((item) => item.value !== farm.value),
                          )
                        }
                      >
                        Bỏ {farm.label}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {targetSlug && additionalFarms.length < 4 && (
                <div className={styles.actions}>
                  <Combobox
                    name="additionalFarm"
                    label="Chọn thêm nhà vườn"
                    options={gardeners.options.filter(
                      (farm) =>
                        farm.value !== targetSlug &&
                        farm.value !== user?.farm?.slug &&
                        additionalFarms.every((entry) => entry.value !== farm.value),
                    )}
                    value={additionalFarm}
                    onValueChange={selectAdditionalFarm}
                    onSearchChange={gardeners.setText}
                  />
                  <Button
                    type="button"
                    tone="secondary"
                    disabled={!additionalFarm}
                    onClick={() => {
                      const match = gardeners.options.find((farm) => farm.value === additionalFarm);
                      if (
                        match &&
                        match.value !== targetSlug &&
                        !additionalFarms.some((farm) => farm.value === match.value)
                      )
                        setAdditionalFarms((items) => [...items, match]);
                      selectAdditionalFarm('');
                    }}
                  >
                    Thêm nhà vườn
                  </Button>
                </div>
              )}
              {gardeners.isFetching && <p role="status">Đang tải danh sách nhà vườn…</p>}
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
          <details
            className={styles.full}
            open={Boolean(draft?.bidDeadline || errors.bidDeadline || errors.files)}
          >
            <summary>Hạn nhận chào giá và ảnh tham khảo (tùy chọn)</summary>{' '}
            <Control
              {...fields}
              type="datetime-local"
              name="bidDeadline"
              label="Hạn nhận chào giá"
              hint="Giờ Việt Nam. Bỏ trống để dùng hạn mặc định."
              defaultValue={dayTimeInVietnam(draft?.bidDeadline)}
            />
            <div className={styles.full}>
              <WorkspaceFileInput
                label="Ảnh tham khảo (tối đa 10 ảnh)"
                errors={errors}
                disabled={write.isPending}
              />
            </div>
          </details>{' '}
        </div>
        {user?.role === 'member' && !user.emailVerifiedAt && (
          <Notice tone="info">
            Bạn có thể lưu nháp. Hãy <Link to="/xac-minh-email">xác minh email</Link> trước khi gửi.
          </Notice>
        )}
        <Feedback
          error={ownFarmError(write.error)}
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
          after={(_, notice) => navigate(buyerRequests, { state: { notice } })}
        />
      )}
    </section>
  );
}
