import { DetailLayout } from '../workspace/detail-layout';
import { COORDINATOR_ROLES } from '../auth/api';
import { useState, type FocusEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { Disclosure } from '../../components/disclosure';
import { TextField } from '../../components/controls';
import {
  ActionLink,
  Button,
  Empty,
  Field,
  Notice,
  Segmented,
  StatusPill,
} from '../../components/ui';
import controls from '../../components/ui.module.css';
import { ApiError, apiFetch } from '../../lib/api';
import { date, money, unitName } from '../../lib/format';
import { notify } from '../../lib/notify';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { RequestTable, useListBack } from './request-table';
import { QuoteComparisonTable } from './bid-comparison';
import { PageStatusHeader } from '../workspace/page-status';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import capStyles from './allocation-capacity.module.css';
import {
  adminRequests,
  quotePath,
  requestStages,
  savePlan,
  type Plan,
  type RequestDetail,
  type RequestSummary,
} from './api';
import {
  formatLineAllocationNote,
  formatPlanProgress,
  planProgress,
  rfqCoverage,
} from './coverage';
import { NextStep, PlanView, ProgressDetails, RequestSummaryPanel } from './buyer';
import { BidTerms } from './rfq-lines';
import { ActionMenu } from '../workspace/action-menu';

const route = '/quan-tri/dieu-phoi';

// Tab có thể dừng ở ô đã vào khung nhìn nhưng vẫn nằm dưới thanh lưu hoặc điều hướng.
function revealPlanField({ target }: FocusEvent<HTMLFormElement>) {
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
  const { left, width, top, bottom } = target.getBoundingClientRect();
  const x = left + width / 2;
  if ([top + 2, bottom - 2].some((y) => document.elementFromPoint(x, y) !== target)) {
    target.scrollIntoView({ block: 'center', behavior: 'instant' });
  }
}

export function AdminCoordinationPage() {
  return (
    <Protected roles={[...COORDINATOR_ROLES]}>
      <CoordinationList />
    </Protected>
  );
}
export function AdminCoordinationDetailPage() {
  const { id = '' } = useParams();
  return (
    <Protected roles={[...COORDINATOR_ROLES]}>
      <CoordinationDetail key={id} id={id} />
    </Protected>
  );
}
const coordinationViews = [
  { value: 'todo', label: 'Cần xử lý' },
  { value: 'waiting', label: 'Chờ khách duyệt' },
  { value: 'all', label: 'Tất cả' },
];
const viewTitles: Record<string, string> = {
  todo: 'Yêu cầu cần điều phối',
  waiting: 'Yêu cầu chờ khách duyệt phương án',
  all: 'Tất cả yêu cầu đã gửi',
};

function CoordinationList() {
  const { params, setParams, page } = useListParams();
  const search = params.get('tim') ?? '';
  // `tat-ca=1` giữ nguyên để liên kết cũ vẫn mở đúng danh sách.
  const view =
    params.get('tat-ca') === '1' ? 'all' : params.get('cho-duyet') === '1' ? 'waiting' : 'todo';
  const filter = new URLSearchParams({ page: String(page) });
  if (search) filter.set('q', search);
  if (view !== 'all') filter.set('coordination', view === 'waiting' ? 'waiting' : '1');
  const query = useWorkspaceQuery<Page<RequestSummary>>(`${adminRequests}?${filter}`);
  const queryFor = (nextView: string, q: string) => {
    const next = new URLSearchParams();
    if (q) next.set('tim', q);
    if (nextView === 'all') next.set('tat-ca', '1');
    if (nextView === 'waiting') next.set('cho-duyet', '1');
    return next;
  };
  const chips = search
    ? [
        {
          key: 'q',
          label: `Từ khóa: ${search}`,
          onRemove: () => setParams(queryFor(view, '')),
        },
      ]
    : [];
  return (
    <Workspace title="Điều phối">
      <section className={styles.panel}>
        <h2 data-list-title>{viewTitles[view]}</h2>
        <div className={styles.listToolbar}>
          <div className={styles.viewSwitch}>
            <Segmented
              label="Hiển thị"
              value={view}
              options={coordinationViews}
              onChange={(value) => setParams(queryFor(value, search))}
            />
          </div>
          <ListFilters
            search={search}
            chips={chips}
            onClear={() => setParams(queryFor(view, ''))}
            onFilter={(data, options) =>
              setParams(queryFor(view, String(data.get('q') ?? '').trim()), options)
            }
          />
        </div>
        <QueryContent
          query={query}
          empty={({ items }) => !items.length}
          emptyTitle="Chưa có yêu cầu phù hợp"
          next="Đổi từ khóa hoặc chọn Tất cả để xem mọi yêu cầu đã gửi."
        >
          {({ items }) => (
            <RequestTable
              audience="coordinator"
              label="Danh sách điều phối"
              route={route}
              items={items}
            />
          )}
        </QueryContent>
        {query.data && (
          <ListPager
            page={page}
            total={query.data.total}
            onChange={(value) => {
              const next = new URLSearchParams(params);
              next.set('trang', String(value));
              setParams(next);
            }}
          />
        )}
      </section>
    </Workspace>
  );
}
function CoordinationDetail({ id }: { id: string }) {
  const query = useWorkspaceQuery<RequestDetail>(`${adminRequests}/${id}`);
  const back = useListBack(route);
  return (
    <Workspace
      title={query.data?.title || 'Chi tiết điều phối'}
      back={{ to: back, label: 'Danh sách điều phối' }}
    >
      <QueryContent query={query}>{(request) => <Coordination request={request} />}</QueryContent>
    </Workspace>
  );
}
interface PlanConflict {
  planId: string;
  fromVersion: number;
  message: string;
}

function Coordination({ request }: { request: RequestDetail }) {
  const plans = useWorkspaceQuery<Plan[]>(`${quotePath}/${request.id}/plans`);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [planConflict, setPlanConflict] = useState<PlanConflict | null>(null);
  const active = Boolean(request.coordinationRequestedAt) && request.status === 'bidding';
  const draftPlan = plans.data?.find((plan) => plan.status === 'draft') ?? null;
  const awaitingPlan = plans.data?.find((plan) => plan.status === 'awaiting_buyer') ?? null;
  const hasDraft = Boolean(draftPlan);
  // Phương án đã gửi đang chờ khách: đó là việc cần xem trước, form lập mới đóng lại.
  const awaiting = Boolean(awaitingPlan);
  const draftSummary = draftPlan ? planProgress(draftPlan, request) : null;
  const awaitingSummary = awaitingPlan ? planProgress(awaitingPlan, request) : null;
  const coverage = rfqCoverage(request);
  const openDraft = () => {
    if (!draftPlan) return;
    setEditingDraftId(draftPlan.id);
    requestAnimationFrame(() => {
      const box = document.getElementById(`phuong-an-nhap-${draftPlan.id}`);
      box?.scrollIntoView({ behavior: 'auto', block: 'start' });
      box?.querySelector<HTMLElement>('input[type="number"]')?.focus();
    });
  };
  const deliveryLabel = (latest: string | null) =>
    !latest
      ? '—'
      : request.neededOn && latest > request.neededOn
        ? `${date(latest)} (sau hạn)`
        : date(latest);
  const headerFacts = [
    { label: 'Mã yêu cầu', value: request.code },
    { label: 'Cần giao', value: date(request.neededOn) },
    ...(draftSummary
      ? [
          { label: 'Phương án nháp', value: formatPlanProgress(draftSummary) },
          { label: 'Tiền phương án nháp', value: money(draftSummary.value) },
          { label: 'Giao muộn nhất', value: deliveryLabel(draftSummary.latest) },
        ]
      : awaitingSummary
        ? [
            { label: 'Phương án đã gửi', value: formatPlanProgress(awaitingSummary) },
            { label: 'Tiền phương án', value: money(awaitingSummary.value) },
            { label: 'Giao muộn nhất', value: deliveryLabel(awaitingSummary.latest) },
          ]
        : [
            ...coverage.lines.map((line) => {
              const u = unitName[line.unit] ?? line.unit;
              const ratio = `${line.offered.toLocaleString('vi-VN')}/${line.needed.toLocaleString('vi-VN')} ${u}`;
              const state =
                line.shortfall > 0 ? `Thiếu ${line.shortfall.toLocaleString('vi-VN')}` : 'Đủ';
              return {
                label: coverage.lines.length > 1 ? line.title : 'Khả năng chào giá',
                value: `${ratio} (${state})`,
              };
            }),
            ...(coverage.latest
              ? [{ label: 'Giao muộn nhất', value: deliveryLabel(coverage.latest) }]
              : []),
          ]),
  ];
  const sentFirst = (items: Plan[]) =>
    [...items].sort(
      (a, b) => Number(b.status === 'awaiting_buyer') - Number(a.status === 'awaiting_buyer'),
    );
  // Một dòng hàng: tiêu đề khối và nút gợi ý chung một hàng trong biểu mẫu.
  const inlineHeading =
    active &&
    Boolean(plans.data) &&
    !hasDraft &&
    !awaiting &&
    (request.lineItems?.length ?? 0) <= 1 &&
    request.bids.some((bid) => bid.status === 'submitted' && bid.artisan);
  const bidsSection = (
    <section className={styles.panel}>
      <h2>Các chào giá</h2>
      <QuoteComparisonTable request={request} />
    </section>
  );
  return (
    <DetailLayout
      asideFirst
      aside={
        <PageStatusHeader
          status={<StatusPill status={request.status} label={requestStages[request.status]} />}
          deadline={
            request.bidDeadline
              ? {
                  label: 'Hạn nhận chào giá',
                  at: request.bidDeadline,
                  done: request.phase !== 'receiving',
                }
              : undefined
          }
          facts={headerFacts}
          action={
            request.orderId ? (
              <ActionLink to={`/quan-tri/don-hang/${request.orderId}`}>Mở đơn hàng</ActionLink>
            ) : active && plans.data ? (
              draftPlan ? (
                <Button type="button" onClick={openDraft}>
                  Tiếp tục phương án nháp
                </Button>
              ) : awaiting ? (
                <a href="#phuong-an" className={`${controls.button} ${controls.secondary}`}>
                  Xem phương án đã gửi
                </a>
              ) : (
                <a href="#phuong-an" className={`${controls.button} ${controls.secondary}`}>
                  Đến phần lập phương án
                </a>
              )
            ) : undefined
          }
          menu={
            ['sent', 'bidding'].includes(request.status) && (
              <ActionMenu>
                <Command
                  endpoint={`${adminRequests}/${request.id}/cancel`}
                  label="Hủy yêu cầu"
                  danger
                  reason="required"
                  confirm="Yêu cầu bị hủy, mọi chào giá và phương án đang mở hết hiệu lực, các bên liên quan được báo. Không hoàn tác được."
                />
              </ActionMenu>
            )
          }
        >
          <NextStep request={request} inline />
          <ProgressDetails request={request} />
        </PageStatusHeader>
      }
    >
      {!awaiting && bidsSection}
      <section className={styles.panel} id="phuong-an">
        {!inlineHeading && <h2>Phương án cung ứng</h2>}
        <QueryContent query={plans}>
          {(items) => (
            <>
              {planConflict &&
                (!draftPlan ||
                  draftPlan.id !== planConflict.planId ||
                  draftPlan.version !== planConflict.fromVersion) && (
                  <Notice tone="warning">{planConflict.message}</Notice>
                )}
              {active && !hasDraft && !awaiting && (
                <PlanForm request={request} heading={inlineHeading} />
              )}
              {items.length ? (
                <ul className={styles.list}>
                  {sentFirst(items).map((plan) => {
                    const isEditing = editingDraftId === plan.id;
                    return (
                      <li
                        key={plan.id}
                        id={plan.status === 'draft' ? `phuong-an-nhap-${plan.id}` : undefined}
                      >
                        <PlanView plan={plan} />
                        {active && plan.status === 'draft' && (
                          <>
                            <div className={capStyles.draftActions}>
                              <Button
                                type="button"
                                tone="secondary"
                                aria-expanded={isEditing}
                                onClick={() => {
                                  if (isEditing) setPlanConflict(null);
                                  setEditingDraftId(isEditing ? null : plan.id);
                                }}
                              >
                                {isEditing ? 'Hủy sửa' : 'Sửa phương án'}
                              </Button>
                              {isEditing ? (
                                <p className={capStyles.meta}>
                                  Lưu phương án để cập nhật thay đổi rồi mới gửi cho khách.
                                </p>
                              ) : (
                                <Command
                                  endpoint={`/api/admin/plans/${plan.id}/send`}
                                  label="Gửi phương án cho khách"
                                  confirm="Phương án được gửi cho khách mua duyệt và không sửa được nữa."
                                  body={{ version: plan.version }}
                                />
                              )}
                            </div>
                            {isEditing && (
                              <div className={capStyles.draftEditor}>
                                <PlanForm
                                  key={plan.version}
                                  request={request}
                                  plan={plan}
                                  onSaved={() => {
                                    setPlanConflict(null);
                                    setEditingDraftId(null);
                                  }}
                                  onConflict={setPlanConflict}
                                />
                              </div>
                            )}
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : !active ? (
                <p className={styles.meta}>Chưa có phương án. Chờ khách mua nhờ điều phối.</p>
              ) : null}
              {active && !hasDraft && awaiting && (
                <Disclosure summary="Lập phương án mới">
                  <PlanForm request={request} />
                </Disclosure>
              )}
            </>
          )}
        </QueryContent>
      </section>
      {awaiting && bidsSection}
      <RequestSummaryPanel request={request} />
    </DetailLayout>
  );
}

interface SuggestedPlan {
  lines: { bidId: string; quantity: number }[];
  shortfall: number;
  quantity: number;
}

function PlanForm(props: {
  request: RequestDetail;
  plan?: Plan;
  heading?: boolean;
  onSaved?: () => void;
  onConflict?: (conflict: PlanConflict) => void;
}) {
  return (props.request.lineItems?.length ?? 0) > 1 ? (
    <MultiLinePlanForm {...props} />
  ) : (
    <LegacyPlanForm {...props} />
  );
}

function reportPlanConflict(
  plan: Plan | undefined,
  error: unknown,
  onConflict?: (conflict: PlanConflict) => void,
) {
  if (
    plan &&
    error instanceof ApiError &&
    error.status === 409 &&
    (error.details.code === 'PLAN_CHANGED' || error.details.code === 'PLAN_LOCKED')
  ) {
    onConflict?.({
      planId: plan.id,
      fromVersion: plan.version,
      message: error.message,
    });
  }
}

function MultiLinePlanForm({
  request,
  plan,
  onSaved,
  onConflict,
}: {
  request: RequestDetail;
  plan?: Plan;
  onSaved?: () => void;
  onConflict?: (conflict: PlanConflict) => void;
}) {
  const lines = request.lineItems ?? [];
  const bids = request.bids.filter((bid) => bid.status === 'submitted' && bid.artisan);
  const [entered, setEntered] = useState<Record<string, number>>(() =>
    Object.fromEntries(
      (plan?.lines ?? []).map((item) => [`${item.bidId}:${item.rfqLineItemId}`, item.quantity]),
    ),
  );
  const syncEntered = (form: HTMLFormElement) => {
    const fd = new FormData(form);
    const next: Record<string, number> = {};
    for (const [key, value] of fd.entries()) {
      if (key.includes(':')) {
        const qty = Number(value);
        if (Number.isFinite(qty) && qty > 0) next[key] = qty;
      }
    }
    setEntered(next);
  };
  const write = useWrite(
    async (data: FormData) => {
      try {
        return await savePlan(request.id, plan?.id, {
          note: data.get('note') || null,
          lines: bids.flatMap((bid) =>
            (bid.lineItems ?? []).flatMap((quote) => {
              const quantity = Number(data.get(bid.id + ':' + quote.rfqLineItemId));
              return quantity > 0
                ? [
                    {
                      bidId: bid.id,
                      bidVersion: bid.version,
                      rfqLineItemId: quote.rfqLineItemId,
                      quantity,
                    },
                  ]
                : [];
            }),
          ),
          ...(plan ? { version: plan.version } : {}),
        });
      } catch (error) {
        reportPlanConflict(plan, error, onConflict);
        throw error;
      }
    },
    () => {
      notify.success('Đã lưu phương án cung ứng');
      onSaved?.();
    },
  );
  const totalValue = bids.reduce(
    (n, b) =>
      n +
      (b.lineItems ?? []).reduce(
        (v, q) => v + (entered[b.id + ':' + q.rfqLineItemId] ?? 0) * Number(q.unitPrice),
        0,
      ),
    0,
  );
  const latestDelivery =
    bids
      .filter((bid) =>
        (bid.lineItems ?? []).some((q) => (entered[`${bid.id}:${q.rfqLineItemId}`] ?? 0) > 0),
      )
      .map((bid) => bid.deliverableOn)
      .sort()
      .at(-1) ?? null;
  return (
    <form
      className={capStyles.planForm}
      onFocus={revealPlanField}
      onInput={(event) => syncEntered(event.currentTarget)}
      onChange={(event) => syncEntered(event.currentTarget)}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      {lines.map((line) => {
        const allocatedLine = bids.reduce(
          (sum, bid) => sum + (entered[`${bid.id}:${line.id}`] ?? 0),
          0,
        );
        const linePct =
          line.quantity > 0 ? Math.min(100, Math.round((allocatedLine / line.quantity) * 100)) : 0;
        const overDemand = allocatedLine > line.quantity;
        return (
          <fieldset className={capStyles.bidGrid} key={line.id}>
            <legend>
              {line.title} · {line.quantity.toLocaleString('vi-VN')} {unitName[line.unit]}
            </legend>
            {allocatedLine > 0 && (
              <div className={`${capStyles.wide} ${capStyles.capRow}`}>
                <div className={capStyles.track}>
                  <span
                    className={overDemand ? capStyles.fillOver : capStyles.fill}
                    style={{ transform: `scaleX(${linePct / 100})` }}
                  />
                </div>
                <p className={overDemand ? capStyles.warn : capStyles.meta}>
                  Đã phân bổ {allocatedLine.toLocaleString('vi-VN')} /{' '}
                  {line.quantity.toLocaleString('vi-VN')} {unitName[line.unit]} ({linePct}%)
                  {overDemand
                    ? ' · Vượt nhu cầu dòng hoa'
                    : allocatedLine < line.quantity
                      ? ` · Còn thiếu ${(line.quantity - allocatedLine).toLocaleString('vi-VN')} ${unitName[line.unit]}`
                      : ''}
                </p>
              </div>
            )}
            {bids.flatMap((bid) => {
              const quote = bid.lineItems?.find((row) => row.rfqLineItemId === line.id);
              if (!quote) return [];
              const val = entered[`${bid.id}:${line.id}`] ?? 0;
              const capPct =
                quote.maxQuantity > 0
                  ? Math.min(100, Math.round((val / quote.maxQuantity) * 100))
                  : 0;
              const overBid = val > quote.maxQuantity;
              const initialQty = plan?.lines.find(
                (item) => item.bidId === bid.id && item.rfqLineItemId === line.id,
              )?.quantity;
              return (
                <div key={bid.id} className={capStyles.capRow}>
                  <Field name={`ml-${bid.id}-${line.id}`} label={bid.artisan!.name}>
                    <TextField
                      id={`ml-${bid.id}-${line.id}`}
                      type="number"
                      name={bid.id + ':' + line.id}
                      placeholder="0"
                      min={0}
                      max={quote.maxQuantity}
                      disabled={write.isPending}
                      defaultValue={initialQty && initialQty > 0 ? String(initialQty) : ''}
                    />
                  </Field>
                  <BidTerms
                    max={`${quote.maxQuantity.toLocaleString('vi-VN')} ${unitName[line.unit]}`}
                    price={`${money(Number(quote.unitPrice))} / ${unitName[line.unit]}`}
                    validUntil={bid.validUntil}
                  />
                  {val > 0 && (
                    <>
                      <div className={capStyles.track}>
                        <span
                          className={
                            overBid
                              ? capStyles.fillOver
                              : capPct > 85
                                ? capStyles.fillWarn
                                : capStyles.fill
                          }
                          style={{ transform: `scaleX(${capPct / 100})` }}
                        />
                      </div>
                      <p className={overBid ? capStyles.warn : capStyles.meta}>
                        Đang lấy {val.toLocaleString('vi-VN')} /{' '}
                        {quote.maxQuantity.toLocaleString('vi-VN')} ({capPct}%)
                        {overBid ? ' · Vượt mức chào tối đa' : ''}
                      </p>
                    </>
                  )}
                </div>
              );
            })}
          </fieldset>
        );
      })}
      <Control
        as="textarea"
        name="note"
        errors={write.fields}
        label="Ghi chú phương án"
        maxLength={1000}
        defaultValue={plan?.note}
        hint="Giải thích khi phương án còn thiếu số lượng."
      />
      <Feedback error={write.error} />
      <div className={capStyles.stickySummary}>
        <div className={capStyles.stickyRow}>
          <div>
            <p className={capStyles.summaryLine} role="status">
              <strong>Tạm tính {money(totalValue)}</strong>
              {request.neededOn ? ` · Cần giao ${date(request.neededOn)}` : ''}
              {latestDelivery
                ? ` · Giao muộn nhất ${date(latestDelivery)}${request.neededOn && latestDelivery > request.neededOn ? ' (sau hạn)' : ''}`
                : ''}
            </p>
            <div className={capStyles.summaryLinesWrap}>
              {lines.map((l) => {
                const allocated = bids.reduce((n, b) => n + (entered[b.id + ':' + l.id] ?? 0), 0);
                const status = formatLineAllocationNote(allocated, l.quantity);
                return (
                  <span key={l.id} className={status.over ? capStyles.warn : undefined}>
                    {l.title}: {allocated.toLocaleString('vi-VN')} /{' '}
                    {l.quantity.toLocaleString('vi-VN')} {unitName[l.unit]} {status.text}
                  </span>
                );
              })}
            </div>
          </div>
          <Button type="submit" busy={write.isPending} disabled={write.isPending}>
            {write.isPending ? 'Đang lưu…' : 'Lưu phương án'}
          </Button>
        </div>
      </div>
    </form>
  );
}

function LegacyPlanForm({
  request,
  plan,
  heading,
  onSaved,
  onConflict,
}: {
  request: RequestDetail;
  plan?: Plan;
  heading?: boolean;
  onSaved?: () => void;
  onConflict?: (conflict: PlanConflict) => void;
}) {
  const [quantities, setQuantities] = useState<Record<string, number>>(() =>
    Object.fromEntries(plan?.lines.map(({ bidId, quantity }) => [bidId, quantity]) ?? []),
  );
  const bids = request.bids.filter((bid) => bid.status === 'submitted' && bid.artisan);
  const activeLines = bids.filter((bid) => (quantities[bid.id] ?? 0) > 0);
  const total = activeLines.reduce((sum, bid) => sum + (quantities[bid.id] ?? 0), 0);
  const value = activeLines.reduce(
    (sum, bid) => sum + (quantities[bid.id] ?? 0) * bid.unitPrice,
    0,
  );
  const latestDelivery =
    activeLines
      .map((bid) => bid.deliverableOn)
      .sort()
      .at(-1) ?? null;
  const reqQty = request.quantity ?? 0;
  const incomplete = total > 0 && total < reqQty;
  const overReq = reqQty > 0 && total > reqQty;
  const reqPct = reqQty > 0 ? Math.min(100, Math.round((total / reqQty) * 100)) : 0;
  const [totalError, setTotalError] = useState<string>();
  const unit = unitName[request.unit ?? ''];

  const applySuggestion = useMutation({
    mutationFn: () => apiFetch<SuggestedPlan>(`${adminRequests}/${request.id}/plan-suggestion`),
    onSuccess: (data) => {
      if (!data.lines.length) {
        notify.warning('Chưa có phương án gợi ý phù hợp từ các chào giá hiện tại');
        return;
      }
      setTotalError(undefined);
      setQuantities(Object.fromEntries(data.lines.map(({ bidId, quantity }) => [bidId, quantity])));
      notify.info(
        data.shortfall
          ? `Đã điền gợi ý ${data.lines.length} nhà vườn (còn thiếu ${data.shortfall.toLocaleString('vi-VN')} ${unit})`
          : `Đã điền gợi ý phân bổ cho ${data.lines.length} nhà vườn`,
      );
    },
    onError: (err) => notify.failure(err),
  });

  const write = useWrite(
    async (data: FormData) => {
      try {
        return await savePlan(request.id, plan?.id, {
          note: data.get('note') || null,
          lines: activeLines.map((bid) => ({ bidId: bid.id, quantity: quantities[bid.id] })),
          ...(plan ? { version: plan.version } : {}),
        });
      } catch (error) {
        reportPlanConflict(plan, error, onConflict);
        throw error;
      }
    },
    () => {
      notify.success('Đã lưu phương án cung ứng');
      onSaved?.();
    },
  );
  const input = { errors: write.fields, disabled: write.isPending };
  if (!bids.length)
    return (
      <Empty title="Chưa có chào giá khả dụng">
        Cần có chào giá còn hiệu lực để tạo phương án.
      </Empty>
    );
  return (
    <form
      className={capStyles.planForm}
      onFocus={revealPlanField}
      onSubmit={(event) => {
        // Nút luôn bấm được: tổng không hợp lệ thì nêu lỗi tại chỗ và đưa tiêu điểm về ô số lượng, không vô hiệu nút.
        const problem =
          total < 1
            ? 'Nhập số lượng cho ít nhất một nhà vườn.'
            : total > reqQty
              ? `Tổng ${total.toLocaleString('vi-VN')} ${unit} vượt số lượng yêu cầu (${reqQty.toLocaleString('vi-VN')} ${unit}). Giảm số lượng của một nhà vườn.`
              : undefined;
        setTotalError(problem);
        if (problem) {
          event.preventDefault();
          event.currentTarget.querySelector<HTMLElement>('input[type="number"]')?.focus();
          return;
        }
        write.submit(event, new FormData(event.currentTarget));
      }}
    >
      <div className={capStyles.toolbar}>
        {heading && <h2>Phương án cung ứng</h2>}
        <Button
          type="button"
          tone="secondary"
          busy={applySuggestion.isPending}
          disabled={write.isPending || applySuggestion.isPending}
          onClick={() => applySuggestion.mutate()}
        >
          {applySuggestion.isPending ? 'Đang lấy gợi ý…' : 'Điền gợi ý phân bổ'}
        </Button>
        {total > 0 && (
          <Button
            type="button"
            tone="quiet"
            disabled={write.isPending}
            onClick={() => {
              setTotalError(undefined);
              setQuantities({});
            }}
          >
            Xóa số đã nhập
          </Button>
        )}
      </div>
      {/* Khối riêng để thanh lưu (sticky) không trượt lên đè nút gợi ý. */}
      <div>
        <fieldset className={capStyles.bidGrid}>
          <legend>Phân bổ theo nhà vườn</legend>
          {bids.map((bid) => {
            const line = activeLines.findIndex((row) => row.id === bid.id);
            const field = line >= 0 ? `lines.${line}.quantity` : `unused.${bid.id}`;
            const val = quantities[bid.id] ?? 0;
            const capPct =
              bid.quantity > 0 ? Math.min(100, Math.round((val / bid.quantity) * 100)) : 0;
            const overBid = val > bid.quantity;
            return (
              <div key={bid.id} className={capStyles.capRow}>
                <Field
                  name={`plan-${bid.id}`}
                  label={bid.artisan!.name}
                  error={write.fields[field]}
                >
                  <TextField
                    id={`plan-${bid.id}`}
                    aria-label={`Số lượng · ${bid.artisan!.name}`}
                    name={field}
                    placeholder="0"
                    type="number"
                    min={0}
                    max={bid.quantity}
                    disabled={write.isPending}
                    value={val > 0 ? String(val) : ''}
                    onChange={(event) => {
                      setTotalError(undefined);
                      const raw = event.target.value;
                      const parsed = raw === '' ? 0 : Number(raw);
                      setQuantities((old) => ({
                        ...old,
                        [bid.id]: Number.isFinite(parsed) && parsed > 0 ? parsed : 0,
                      }));
                    }}
                  />
                </Field>
                <BidTerms
                  max={`${bid.quantity.toLocaleString('vi-VN')} ${unit}`}
                  price={`${money(bid.unitPrice)} / ${unit}`}
                  validUntil={bid.validUntil}
                />
                {val > 0 && (
                  <>
                    <div className={capStyles.track}>
                      <span
                        className={
                          overBid
                            ? capStyles.fillOver
                            : capPct > 85
                              ? capStyles.fillWarn
                              : capStyles.fill
                        }
                        style={{ transform: `scaleX(${capPct / 100})` }}
                      />
                    </div>
                    <p className={overBid ? capStyles.warn : capStyles.meta}>
                      Đang lấy {val.toLocaleString('vi-VN')} /{' '}
                      {bid.quantity.toLocaleString('vi-VN')} ({capPct}%)
                      {overBid ? ' · Vượt mức chào của vườn' : ''}
                    </p>
                  </>
                )}
              </div>
            );
          })}
        </fieldset>
        <Control
          {...input}
          label="Ghi chú phương án"
          name="note"
          as="textarea"
          maxLength={1000}
          required={incomplete}
          defaultValue={plan?.note}
          hint={incomplete ? 'Giải thích phần còn thiếu.' : undefined}
        />
        {(totalError || !!write.fields.lines?.length) && (
          <p role="alert" className={styles.danger}>
            {totalError ?? write.fields.lines?.join(' ')}
          </p>
        )}
        <Feedback error={write.error} />
        <div className={capStyles.stickySummary}>
          <div className={capStyles.track}>
            <span
              className={overReq ? capStyles.fillOver : capStyles.fill}
              style={{ transform: `scaleX(${reqPct / 100})` }}
            />
          </div>
          <div className={capStyles.stickyRow}>
            <div>
              <p className={capStyles.summaryLine} role="status">
                <strong>
                  {total.toLocaleString('vi-VN')} / {reqQty.toLocaleString('vi-VN')} {unit}
                </strong>{' '}
                · {money(value)}
                {overReq
                  ? ` · Vượt ${(total - reqQty).toLocaleString('vi-VN')} ${unit}`
                  : incomplete
                    ? ` · Còn thiếu ${(reqQty - total).toLocaleString('vi-VN')} ${unit}`
                    : reqQty > 0 && total === reqQty
                      ? ' · Đủ nhu cầu'
                      : ''}
              </p>
              {(request.neededOn || latestDelivery) && (
                <p className={capStyles.meta}>
                  {request.neededOn ? `Cần giao ${date(request.neededOn)}` : ''}
                  {request.neededOn && latestDelivery ? ' · ' : ''}
                  {latestDelivery
                    ? `Giao muộn nhất ${date(latestDelivery)}${request.neededOn && latestDelivery > request.neededOn ? ' (sau hạn)' : ''}`
                    : ''}
                </p>
              )}
            </div>
            <Button type="submit" busy={write.isPending} disabled={write.isPending}>
              {write.isPending ? 'Đang lưu…' : 'Lưu phương án'}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
