import type { SamplePrefill } from '../retail/api';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, useEffect } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { date, dayTimeInVietnam, money, normalizePhone, unitName } from '../../lib/format';
import { fieldErrorsFrom } from '../../lib/field-errors';
import { notify } from '../../lib/notify';
import { bundleHint } from '../../lib/quantity';
import type { Category } from '../../lib/types';
import { Combobox, type ComboOption } from '../../components/combobox';
import { Disclosure } from '../../components/disclosure';
import { Stepper } from '../../components/stepper';
import { Button, ConfirmDialog, ErrorState, Notice } from '../../components/ui';
import { addressKey, getAddresses, useSession } from '../auth/api';
import { formatFullAddress } from '../auth/address-format';
import type { ArtisanDetail } from '../artisans/api';
import { useArtisanOptions } from '../artisans/options';
import type { ProductDetail } from '../catalog/api';
import { useWorkspaceQuery } from '../workspace/data';
import {
  Command,
  Control,
  Feedback,
  MoneyControl,
  useWrite,
  type Errors,
} from '../workspace/forms';
import { WorkspaceFileInput } from '../workspace/file-input';
import { FormLayout } from '../workspace/detail-layout';
import { QueryContent, Workspace } from '../workspace/layout';
import { FactList } from '../../components/fact-list';
import styles from '../workspace/workspace.module.css';
import draftStyles from './draft.module.css';
import {
  buyerRequests,
  draftFieldAlias,
  quotePath,
  requestStages,
  saveRequestDraft,
  sendRequest,
  uploadRequestImages,
  type Party,
  type RequestDetail,
  type RfqLine,
} from './api';
import {
  draftFeedbackError,
  findFirstVisibleInvalid,
  targetStepForDraftErrors,
  type DraftStep,
} from './draft-recovery';
import { RequestSteps } from './progress';
import { useListBack } from './request-table';

const units = ['canh', 'bo', 'chau', 'lang', 'cay', 'hop'];

const RFQ_FORM_STEPS = [
  { key: 'flowers', label: 'Hoa và số lượng' },
  { key: 'delivery', label: 'Giao nhận và liên hệ' },
  { key: 'review', label: 'Xem lại và gửi', activeText: 'Đang xem lại' },
] as const;

const RECEIVE_METHOD_LABELS: Record<string, string> = {
  pickup: 'Nhận tại vườn',
  delivery: 'Giao tới địa chỉ',
  farm_delivery: 'Nhà vườn giao',
  cooperative_cold_truck: 'Xe lạnh hợp tác xã',
  '3pl': 'Đơn vị vận chuyển',
};

interface ReviewSnapshot {
  categoryName: string;
  title: string;
  specification: string;
  quantity: string;
  unit: string;
  desiredUnitPrice: string;
  extraLines: { title: string; quantity: string; unit: string; spec: string }[];
  filesCount: number;
  neededOn: string;
  receiveMethod: string;
  deliveryAddress: string;
  deliveryTimeSlot: string;
  scopeLabel: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  bidDeadline: string;
}

export function NewDraft() {
  const [params] = useSearchParams();
  const back = useListBack(buyerRequests);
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
    <Workspace title="Tạo yêu cầu báo giá" back={{ to: back, label: 'Danh sách yêu cầu' }}>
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
  const { search } = useLocation();
  const back = useListBack(buyerRequests);
  const grade = product?.variants?.find((v) => v.id === params.get('quy-cach'));
  const user = useSession().data?.user;
  const navigate = useNavigate();
  const addresses = useQuery({
    queryKey: addressKey(user?.id),
    queryFn: getAddresses,
    enabled: Boolean(user) && !draft,
  });
  const defaultAddress = addresses.data?.find((address) => address.isDefault);
  const addressText = defaultAddress ? formatFullAddress(defaultAddress).slice(0, 255) : undefined;
  const own = user?.farm?.slug;
  const candidate = draft?.target ?? target;
  const preferred = candidate?.slug === own ? undefined : candidate;
  const [scope, setScope] = useState(draft?.scope ?? (preferred ? 'targeted' : 'general'));
  const [receiveMethod, setReceiveMethod] = useState(draft?.receiveMethod ?? 'pickup');
  const [neededOn, setNeededOn] = useState(draft?.neededOn ?? '');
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
  const [step, setStep] = useState<DraftStep>(0);
  const [focusTick, setFocusTick] = useState(0);
  const pendingFocusRef = useRef(false);
  const [reviewSnapshot, setReviewSnapshot] = useState<ReviewSnapshot | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const formId = useId();
  const [sending, setSending] = useState<FormData | null>(null);
  const requestFocusInvalid = () => {
    pendingFocusRef.current = true;
    setFocusTick((count) => count + 1);
  };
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
      try {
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
        const item = await saveRequestDraft(saved, {
          ...data,
          ...(lineItems ? { lineItems } : {}),
          ...(targetArtisanSlugs ? { targetArtisanSlugs } : {}),
        });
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
          await uploadRequestImages(item.id, files);
          setSavedFiles((old) => [...old, ...files]);
        }
        if (send) await sendRequest(item.id);
        return { id: item.id, send };
      } catch (error) {
        const apiFields = fieldErrorsFrom(error, draftFieldAlias);
        if (Object.keys(apiFields).length > 0) {
          setStep((current) => targetStepForDraftErrors(apiFields, current) ?? current);
          requestFocusInvalid();
        }
        throw error;
      }
    },
    ({ id, send }) => {
      if (send) {
        notify.success('Đã gửi yêu cầu báo giá.');
        navigate(`${buyerRequests}/${id}${draft ? search : ''}`, { replace: !draft });
      } else {
        notify.success('Đã lưu bản nháp.');
        if (!draft) navigate(`${buyerRequests}/${id}${search}`, { replace: true });
      }
    },
    draftFieldAlias,
  );
  const errors = { ...write.fields, ...localErrors };
  const fields = { errors, disabled: write.isPending };
  const reference = draft?.referenceProduct ?? product;
  const deliveryMonth = Number(neededOn.slice(5, 7));
  const outsideSeason =
    deliveryMonth > 0 &&
    !!reference?.seasonMonths?.length &&
    !reference.seasonMonths.includes(deliveryMonth);
  const bundleSize =
    grade?.bundleSize ?? product?.bundleSize ?? draft?.referenceProduct?.bundleSize ?? null;

  const validateFlowersStep = (values: FormData): Errors => {
    const next: Errors = {};
    if (!String(values.get('categoryId') ?? '').trim()) next.categoryId = ['Chọn phân loại hoa.'];
    const titleVal = String(values.get('title') ?? '').trim();
    if (!titleVal) next.title = ['Nhập tiêu đề.'];
    else if (titleVal.length < 5) next.title = ['Tiêu đề cần ít nhất 5 ký tự.'];
    const specVal = String(values.get('specification') ?? '').trim();
    if (!specVal) next.specification = ['Nhập quy cách.'];
    else if (specVal.length < 10) next.specification = ['Mô tả quy cách cần ít nhất 10 ký tự.'];
    const qtyVal = Number(values.get('quantity') ?? 0);
    if (!String(values.get('quantity') ?? '').trim() || !Number.isFinite(qtyVal) || qtyVal < 1)
      next.quantity = ['Nhập số lượng từ 1.'];
    if (!String(values.get('unit') ?? '').trim()) next.unit = ['Chọn đơn vị tính.'];
    extras.forEach((_, index) => {
      if (!String(values.get(`category-${index}`) ?? '').trim())
        next[`category-${index}`] = ['Chọn phân loại hoa.'];
      if (!String(values.get(`title-${index}`) ?? '').trim())
        next[`title-${index}`] = ['Nhập tên hoa.'];
      const extraQty = Number(values.get(`quantity-${index}`) ?? 0);
      if (!Number.isFinite(extraQty) || extraQty < 1)
        next[`quantity-${index}`] = ['Nhập số lượng từ 1.'];
    });
    const files = values
      .getAll('files')
      .filter((entry): entry is File => entry instanceof File && !!entry.size);
    if (files.length + (draft?.images.length ?? 0) > 10)
      next.files = ['Chọn tối đa 10 ảnh cho mỗi yêu cầu.'];
    return next;
  };

  const validateDeliveryStep = (
    values: FormData,
    matchingField: 'categoryId' | 'scope' = 'categoryId',
  ): Errors => {
    const next: Errors = {};
    const needed: Record<string, string> = {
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
    if (scope === 'general' && category) {
      if (matching.isError)
        next[matchingField] = [
          'Chưa đếm được số nhà vườn phù hợp. Bấm “Thử lại” ở dưới rồi gửi lại.',
        ];
      else if (!matching.data)
        next[matchingField] = ['Đang đếm nhà vườn phù hợp. Chờ vài giây rồi gửi lại.'];
      else if (matching.data.count === 0)
        next[matchingField] = ['Đổi phân loại hoa hoặc gửi chỉ định cho một nhà vườn.'];
    }
    return next;
  };

  const buildSnapshot = (values: FormData): ReviewSnapshot => {
    const catId = String(values.get('categoryId') ?? '');
    const catName = categories.find((c) => c.id === catId)?.name ?? 'Chưa chọn';
    const targetName = gardenerOptions.find((g) => g.value === targetSlug)?.label ?? targetSlug;
    const scopeLabel =
      scope === 'targeted'
        ? [targetName, ...additionalFarms.map((f) => f.label)].filter(Boolean).join(', ')
        : `Chung, ${matching.data?.count ?? 0} nhà vườn phù hợp`;
    const files = values
      .getAll('files')
      .filter((entry): entry is File => entry instanceof File && !!entry.size);
    return {
      categoryName: catName,
      title: String(values.get('title') ?? '').trim(),
      specification: String(values.get('specification') ?? '').trim(),
      quantity: String(values.get('quantity') ?? '').trim(),
      unit: String(values.get('unit') ?? 'canh'),
      desiredUnitPrice: String(values.get('desiredUnitPrice') ?? '').trim(),
      extraLines: extras.map((_, index) => ({
        title: String(values.get(`title-${index}`) ?? '').trim(),
        quantity: String(values.get(`quantity-${index}`) ?? '').trim(),
        unit: String(values.get(`unit-${index}`) ?? 'canh'),
        spec: String(values.get(`spec-${index}`) ?? '').trim(),
      })),
      filesCount: files.length + (draft?.images.length ?? 0),
      neededOn: String(values.get('neededOn') ?? '').trim(),
      receiveMethod: String(values.get('receiveMethod') ?? 'pickup'),
      deliveryAddress: String(values.get('deliveryAddress') ?? '').trim(),
      deliveryTimeSlot: String(values.get('deliveryTimeSlot') ?? '').trim(),
      scopeLabel,
      contactName: String(values.get('contactName') ?? '').trim(),
      contactPhone: String(values.get('contactPhone') ?? '').trim(),
      contactEmail: String(values.get('contactEmail') ?? '').trim(),
      bidDeadline: String(values.get('bidDeadline') ?? '').trim(),
    };
  };

  useEffect(() => {
    if (!pendingFocusRef.current) return;
    const target = findFirstVisibleInvalid(formRef.current);
    if (target) {
      pendingFocusRef.current = false;
      target.focus();
      return;
    }
    if (write.error || Object.keys(localErrors).length > 0) {
      pendingFocusRef.current = false;
      formRef.current?.querySelector<HTMLElement>('[role="alert"]')?.scrollIntoView({
        block: 'nearest',
      });
    }
  }, [step, focusTick, write.error, localErrors]);

  const goNextStep = () => {
    const form = formRef.current;
    if (!form) return;
    const values = new FormData(form);
    if (step === 0) {
      const next = validateFlowersStep(values);
      setLocalErrors(next);
      if (Object.keys(next).length) {
        requestFocusInvalid();
        return;
      }
      setStep(1);
    } else if (step === 1) {
      const next = validateDeliveryStep(values, 'categoryId');
      setLocalErrors(next);
      if (Object.keys(next).length) {
        if (next.categoryId && Object.keys(next).length === 1) setStep(0);
        requestFocusInvalid();
        return;
      }
      setReviewSnapshot(buildSnapshot(values));
      setStep(2);
    }
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const send = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'send';
    const files = values
      .getAll('files')
      .filter((entry): entry is File => entry instanceof File && !!entry.size);
    const next: Errors = {};
    if (files.length + (draft?.images.length ?? 0) > 10)
      next.files = ['Chọn tối đa 10 ảnh cho mỗi yêu cầu.'];
    if (send) {
      // Khi bấm gửi ở bước xem lại, lỗi đếm nhà vườn hoặc 0 nhà vườn đi về bước 1 nơi có nút Thử lại và Phạm vi gửi.
      Object.assign(next, validateFlowersStep(values), validateDeliveryStep(values, 'scope'));
    }
    setLocalErrors(next);
    if (Object.keys(next).length) {
      const target = targetStepForDraftErrors(next, step);
      if (target !== null && target !== step) setStep(target);
      requestFocusInvalid();
      return;
    }
    // Gửi yêu cầu không hoàn tác được (QT-CH-06): chỉ gọi API sau khi người dùng xác nhận trong hộp thoại.
    if (send) setSending(values);
    else write.submit(event, { values, send });
  };

  const feedbackError = draftFeedbackError(write.error, errors, {
    step,
    scope,
    receiveMethod,
    extraCount: extras.length,
    addressesLoading: addresses.isLoading,
  });

  // Tóm tắt cột phải đọc thẳng từ biểu mẫu: sau mỗi lần dựng và mỗi lần gõ.
  const [live, setLive] = useState<ReviewSnapshot | null>(null);
  const refreshLive = () => {
    if (!formRef.current) return;
    const next = buildSnapshot(new FormData(formRef.current));
    setLive((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
  };
  useEffect(refreshLive);

  const panel = (
    <section className={`${styles.panel} ${draftStyles.panel}`}>
      <div className={draftStyles.stepperWrap}>
        <Stepper
          steps={RFQ_FORM_STEPS}
          current={RFQ_FORM_STEPS[step]!.key}
          mode="form"
          finished={Boolean(write.data?.send)}
          completedText="Đã gửi"
          label="Các bước tạo yêu cầu báo giá"
        />
      </div>
      <h2>{draft ? 'Chỉnh sửa bản nháp' : RFQ_FORM_STEPS[step]!.label}</h2>
      {draft && (
        // Trạng thái hiện tại và kế tiếp trong một dòng; vòng đời sáu mốc chỉ mở khi cần.
        <div className={draftStyles.lifecycle}>
          <Disclosure
            summary={`${requestStages.draft} · Sau khi gửi: ${requestStages.sent.toLowerCase()}`}
          >
            <RequestSteps status="draft" stoppedAt="draft" />
          </Disclosure>
        </div>
      )}
      {scope === 'targeted' && targetSlug && (
        <p className={draftStyles.prefillNote}>
          Gửi chỉ định tới nhà vườn:{' '}
          <strong>
            {gardenerOptions.find((item) => item.value === targetSlug)?.label ?? targetSlug}
          </strong>
        </p>
      )}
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
      <form id={formId} ref={formRef} onSubmit={submit} onInput={refreshLive} noValidate>
        <div className={draftStyles.stepPane} hidden={step !== 0}>
          <p className={draftStyles.stepIntro}>
            Nhập loại hoa, quy cách và số lượng cần đặt sỉ. Bạn có thể lưu nháp bất cứ lúc nào.
          </p>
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
                      .join(', ')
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
              {units.map((unitItem) => (
                <option value={unitItem} key={unitItem}>
                  {unitName[unitItem]}
                </option>
              ))}
            </Control>
            <MoneyControl
              {...fields}
              name="desiredUnitPrice"
              label="Đơn giá mong muốn (đồng)"
              hint="Gõ 3200 hoặc 3.200 đều là 3.200 đồng."
              max={100_000_000}
              defaultValue={draft?.desiredUnitPrice}
            />
            {extras.map((line, i) => (
              <fieldset className={`${styles.full} ${draftStyles.extraLine}`} key={line.id || i}>
                <legend className={draftStyles.extraLineLegend}>Dòng hoa {i + 2}</legend>
                <div className={draftStyles.extraLineAction}>
                  <Button
                    type="button"
                    tone="quiet"
                    disabled={write.isPending}
                    onClick={() => setExtras((items) => items.filter((_, index) => index !== i))}
                  >
                    Bỏ dòng hoa này
                  </Button>
                </div>
                <div className={styles.grid}>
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
                  <div className={styles.full}>
                    <Control
                      {...fields}
                      as="textarea"
                      name={`spec-${i}`}
                      label="Quy cách dòng hoa"
                      maxLength={2000}
                      defaultValue={line.specNote}
                      hint="Màu, độ nở, chiều dài cành và cách bó."
                    />
                  </div>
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
                </div>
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
            <details className={styles.full} open={Boolean(errors.files)}>
              <summary>Ảnh tham khảo (tùy chọn)</summary>
              <div className={styles.full}>
                <WorkspaceFileInput
                  label="Ảnh tham khảo (tối đa 10 ảnh)"
                  errors={errors}
                  disabled={write.isPending}
                />
              </div>
            </details>
          </div>
        </div>

        <div className={draftStyles.stepPane} hidden={step !== 1}>
          <p className={draftStyles.stepIntro}>
            Chọn thời gian, hình thức nhận hoa, phạm vi nhà vườn và thông tin liên hệ.
          </p>
          <div className={styles.grid}>
            <Control
              {...fields}
              type="date"
              name="neededOn"
              label="Ngày cần giao"
              defaultValue={draft?.neededOn}
              onChange={(event) => setNeededOn(event.target.value)}
              liveHint
              hint={
                outsideSeason
                  ? `Tháng ${deliveryMonth} nằm ngoài mùa thường có của ${reference?.name}. Vẫn có thể hỏi giá để vườn xác nhận khả năng giao.`
                  : undefined
              }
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
            <Control
              {...fields}
              as="select"
              name="scope"
              label="Phạm vi gửi"
              defaultValue={scope}
              onChange={(event) => {
                setScope(event.target.value);
                setLocalErrors((old) => {
                  if (!old.scope) return old;
                  const next = { ...old };
                  delete next.scope;
                  return next;
                });
              }}
            >
              <option value="general">Chung, các nhà vườn phù hợp</option>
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
                        const match = gardeners.options.find(
                          (farm) => farm.value === additionalFarm,
                        );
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
                  <ErrorState
                    error={matching.error}
                    retry={() => {
                      setLocalErrors((old) => {
                        if (!old.scope && !old.categoryId) return old;
                        const next = { ...old };
                        delete next.scope;
                        delete next.categoryId;
                        return next;
                      });
                      void matching.refetch();
                    }}
                  />
                )}
                {matching.data && (
                  <p role="status">
                    {matching.data.count} nhà vườn phù hợp
                    {matching.data.count === 0 ? '. Hãy đổi loại hoa hoặc gửi chỉ định.' : ''}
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
              open={Boolean(draft?.bidDeadline || errors.bidDeadline)}
            >
              <summary>Hạn nhận chào giá (tùy chọn)</summary>
              <Control
                {...fields}
                type="datetime-local"
                name="bidDeadline"
                label="Hạn nhận chào giá"
                hint="Giờ Việt Nam. Bỏ trống để dùng hạn mặc định."
                defaultValue={dayTimeInVietnam(draft?.bidDeadline)}
              />
            </details>
          </div>
        </div>

        {step === 2 && reviewSnapshot && (
          <div className={draftStyles.stepPane}>
            <p className={draftStyles.stepIntro}>
              Kiểm tra lại thông tin trước khi gửi tới nhà vườn.
            </p>
            <div className={draftStyles.reviewGrid}>
              <section className={draftStyles.reviewCard}>
                <div className={draftStyles.reviewHead}>
                  <h3>Hoa và số lượng</h3>
                  <Button type="button" tone="quiet" onClick={() => setStep(0)}>
                    Chỉnh sửa
                  </Button>
                </div>
                <dl className={draftStyles.reviewList}>
                  <div className={draftStyles.reviewRow}>
                    <dt>Phân loại hoa</dt>
                    <dd>{reviewSnapshot.categoryName}</dd>
                  </div>
                  <div className={draftStyles.reviewRow}>
                    <dt>Tiêu đề</dt>
                    <dd>{reviewSnapshot.title}</dd>
                  </div>
                  <div className={draftStyles.reviewRow}>
                    <dt>Số lượng</dt>
                    <dd>
                      {Number(reviewSnapshot.quantity).toLocaleString('vi-VN')}{' '}
                      {unitName[reviewSnapshot.unit] ?? reviewSnapshot.unit}
                    </dd>
                  </div>
                  {reviewSnapshot.desiredUnitPrice && (
                    <div className={draftStyles.reviewRow}>
                      <dt>Đơn giá mong muốn</dt>
                      <dd>{money(Number(reviewSnapshot.desiredUnitPrice))}</dd>
                    </div>
                  )}
                  <div className={draftStyles.reviewRow}>
                    <dt>Mô tả quy cách</dt>
                    <dd>{reviewSnapshot.specification}</dd>
                  </div>
                  {reviewSnapshot.extraLines.length > 0 && (
                    <div className={draftStyles.reviewRow}>
                      <dt>Dòng hoa bổ sung</dt>
                      <dd>
                        {reviewSnapshot.extraLines
                          .map(
                            (line) =>
                              `${line.title} (${Number(line.quantity).toLocaleString('vi-VN')} ${unitName[line.unit] ?? line.unit})`,
                          )
                          .join(', ')}
                      </dd>
                    </div>
                  )}
                  {reviewSnapshot.filesCount > 0 && (
                    <div className={draftStyles.reviewRow}>
                      <dt>Ảnh tham khảo</dt>
                      <dd>{reviewSnapshot.filesCount} ảnh</dd>
                    </div>
                  )}
                </dl>
              </section>

              <section className={draftStyles.reviewCard}>
                <div className={draftStyles.reviewHead}>
                  <h3>Giao nhận và liên hệ</h3>
                  <Button type="button" tone="quiet" onClick={() => setStep(1)}>
                    Chỉnh sửa
                  </Button>
                </div>
                <dl className={draftStyles.reviewList}>
                  <div className={draftStyles.reviewRow}>
                    <dt>Ngày cần giao</dt>
                    <dd>{date(reviewSnapshot.neededOn)}</dd>
                  </div>
                  <div className={draftStyles.reviewRow}>
                    <dt>Hình thức nhận hàng</dt>
                    <dd>
                      {RECEIVE_METHOD_LABELS[reviewSnapshot.receiveMethod] ??
                        reviewSnapshot.receiveMethod}
                    </dd>
                  </div>
                  {reviewSnapshot.receiveMethod !== 'pickup' && reviewSnapshot.deliveryAddress && (
                    <div className={draftStyles.reviewRow}>
                      <dt>Địa chỉ nhận hàng</dt>
                      <dd>{reviewSnapshot.deliveryAddress}</dd>
                    </div>
                  )}
                  {reviewSnapshot.deliveryTimeSlot && (
                    <div className={draftStyles.reviewRow}>
                      <dt>Khung giờ ưu tiên</dt>
                      <dd>{reviewSnapshot.deliveryTimeSlot}</dd>
                    </div>
                  )}
                  <div className={draftStyles.reviewRow}>
                    <dt>Phạm vi gửi</dt>
                    <dd>{reviewSnapshot.scopeLabel}</dd>
                  </div>
                  <div className={draftStyles.reviewRow}>
                    <dt>Liên hệ</dt>
                    <dd>
                      {[
                        reviewSnapshot.contactName,
                        reviewSnapshot.contactPhone,
                        reviewSnapshot.contactEmail,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </dd>
                  </div>
                  {reviewSnapshot.bidDeadline && (
                    <div className={draftStyles.reviewRow}>
                      <dt>Hạn nhận chào giá</dt>
                      <dd>{reviewSnapshot.bidDeadline.replace('T', ' ')}</dd>
                    </div>
                  )}
                </dl>
              </section>
            </div>
          </div>
        )}

        {user?.role === 'member' && !user.emailVerifiedAt && (
          <Notice tone="info">
            Bạn có thể lưu nháp. Hãy <Link to="/xac-minh-email">xác minh email</Link> trước khi gửi.
          </Notice>
        )}
        <Feedback error={feedbackError} />
      </form>
      {/* Thanh nút nằm ngoài <form> (nối bằng `form`) để khối dính của nó là cả khung: khi đầu biểu mẫu còn thấp
          trên màn hẹp, thanh vẫn nâng lên trên thanh điều hướng đáy thay vì bị giữ ở đầu <form> và bị che. */}
      <div className={`${draftStyles.navBar} ${draft ? '' : draftStyles.flush}`}>
        <div className={draftStyles.navGroup}>
          {step > 0 && (
            <Button
              type="button"
              tone="quiet"
              disabled={write.isPending}
              onClick={() => setStep((prev) => (prev === 2 ? 1 : 0))}
            >
              Quay lại
            </Button>
          )}
          <Button
            type="submit"
            form={formId}
            tone="secondary"
            value="draft"
            formNoValidate
            disabled={write.isPending}
          >
            {write.isPending ? 'Đang lưu…' : 'Lưu nháp'}
          </Button>
        </div>
        <div className={draftStyles.navGroup}>
          {step < 2 ? (
            <Button key="next-step" type="button" onClick={goNextStep} disabled={write.isPending}>
              Tiếp tục
            </Button>
          ) : (
            <Button
              key="submit-rfq"
              type="submit"
              form={formId}
              value="send"
              disabled={write.isPending}
            >
              Gửi yêu cầu báo giá
            </Button>
          )}
        </div>
      </div>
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
        <div className={draftStyles.deleteRow}>
          <Command
            endpoint={`${quotePath}/${draft.id}`}
            method="DELETE"
            label="Xóa bản nháp"
            danger
            confirm="Bản nháp bị xóa và không khôi phục được."
            after={(_, notice) => navigate(back, { state: { notice } })}
          />
        </div>
      )}
    </section>
  );

  // Bước xem lại đã liệt kê đầy đủ nên không lặp thêm tóm tắt.
  return (
    <FormLayout
      aside={step < 2 && live ? <DraftSummary snapshot={live} scope={scope} /> : undefined}
    >
      {panel}
    </FormLayout>
  );
}

function DraftSummary({ snapshot, scope }: { snapshot: ReviewSnapshot; scope: string }) {
  const lines = [snapshot, ...snapshot.extraLines];
  return (
    <section className={styles.panel} aria-label="Tóm tắt yêu cầu">
      <h2>Tóm tắt yêu cầu</h2>
      <ul className={draftStyles.summaryLines}>
        {lines.map((line, index) => (
          <li key={index}>
            <strong>{line.title || `Dòng hoa ${index + 1}`}</strong>
            <span>
              {line.quantity
                ? `${Number(line.quantity).toLocaleString('vi-VN')} ${unitName[line.unit] ?? line.unit}`
                : 'Chưa có số lượng'}
            </span>
          </li>
        ))}
      </ul>
      <FactList
        items={[
          { label: 'Giao ngày', value: snapshot.neededOn ? date(snapshot.neededOn) : 'Chưa chọn' },
          { label: 'Cách nhận', value: RECEIVE_METHOD_LABELS[snapshot.receiveMethod] },
          {
            label: 'Gửi tới',
            value:
              scope === 'targeted'
                ? snapshot.scopeLabel || 'Chưa chọn vườn'
                : 'Các nhà vườn phù hợp',
            wide: true,
          },
          {
            label: 'Giá mong muốn',
            value: snapshot.desiredUnitPrice ? money(Number(snapshot.desiredUnitPrice)) : null,
          },
        ]}
      />
    </section>
  );
}
