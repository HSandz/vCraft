import { COORDINATOR_ROLES } from '../auth/api';
import { useState } from 'react';
import { useParams } from 'react-router';
import { Disclosure } from '../../components/disclosure';
import { Checkbox } from '../../components/controls';
import { ActionLink, Button, Empty, StatusPill } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { date, money, unitName } from '../../lib/format';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import {
  ListFilters,
  ListPager,
  useListParams,
  useSyncedState,
  useWorkspaceQuery,
} from '../workspace/data';
import { Command, Control, Feedback, json, useWrite } from '../workspace/forms';
import { RequestTable } from './request-table';
import { QuoteComparisonTable } from './bid-comparison';
import { BqlRoleHeader } from '../workspace/bql-role-header';
import { PageStatusHeader } from '../workspace/page-status';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import capStyles from './allocation-capacity.module.css';
import {
  quotePath,
  requestStages,
  type Plan,
  type RequestDetail,
  type RequestSummary,
} from './api';
import { PlanView, RequestProgress, RequestSummaryPanel } from './buyer';
import { ActionMenu } from '../workspace/action-menu';

const route = '/quan-tri/dieu-phoi';
const adminRequests = '/api/admin/quotation-requests';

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
function CoordinationList() {
  const { params, setParams, page } = useListParams();
  const search = params.get('tim') ?? '';
  const all = params.get('tat-ca') === '1';
  const [allChecked, setAllChecked] = useSyncedState(all);
  const filter = new URLSearchParams({ page: String(page) });
  if (search) filter.set('q', search);
  if (!all) filter.set('coordination', '1');
  const query = useWorkspaceQuery<Page<RequestSummary>>(`${adminRequests}?${filter}`);
  const chips = [
    ...(search
      ? [
          {
            key: 'q',
            label: `Từ khóa: ${search}`,
            onRemove: () => {
              const next = new URLSearchParams(params);
              next.delete('tim');
              next.delete('trang');
              setParams(next);
            },
          },
        ]
      : []),
    ...(all
      ? [
          {
            key: 'all',
            label: 'Mọi yêu cầu đã gửi',
            onRemove: () => {
              const next = new URLSearchParams(params);
              next.delete('tat-ca');
              next.delete('trang');
              setParams(next);
            },
          },
        ]
      : []),
  ];
  return (
    <Workspace title="Điều phối yêu cầu báo giá">
      <BqlRoleHeader />
      <section className={styles.panel}>
        <h2>{all ? 'Tất cả yêu cầu đã gửi' : 'Yêu cầu cần điều phối'}</h2>
        <ListFilters
          search={search}
          chips={chips}
          onClear={() => setParams(new URLSearchParams())}
          onFilter={(data, options) => {
            const next = new URLSearchParams();
            if (data.get('q')) next.set('tim', String(data.get('q')).trim());
            if (data.get('all')) next.set('tat-ca', '1');
            setParams(next, options);
          }}
        >
          <Checkbox
            name="all"
            value="1"
            label="Xem mọi yêu cầu đã gửi"
            checked={allChecked}
            onChange={(event) => setAllChecked(event.target.checked)}
          />
        </ListFilters>
        <QueryContent
          query={query}
          empty={({ items }) => !items.length}
          emptyTitle="Chưa có yêu cầu phù hợp"
          next="Đổi từ khóa hoặc chọn xem mọi yêu cầu đã gửi."
        >
          {({ items }) => <RequestTable label="Danh sách điều phối" route={route} items={items} />}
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
  return (
    <Workspace
      title={query.data?.title || 'Chi tiết điều phối'}
      back={{ to: route, label: 'Danh sách điều phối' }}
    >
      <QueryContent query={query}>{(request) => <Coordination request={request} />}</QueryContent>
    </Workspace>
  );
}
function Coordination({ request }: { request: RequestDetail }) {
  const plans = useWorkspaceQuery<Plan[]>(`${quotePath}/${request.id}/plans`);
  const active = Boolean(request.coordinationRequestedAt) && request.status === 'bidding';
  const hasDraft = plans.data?.some((plan) => plan.status === 'draft');
  return (
    <>
      <PageStatusHeader
        status={<StatusPill status={request.status} label={requestStages[request.status]} />}
        facts={[
          { label: 'Mã yêu cầu', value: request.code },
          { label: 'Cần giao', value: date(request.neededOn) },
          ...(request.lineItems ?? []).map((line, i) => ({
            label: `${i + 1}. ${line.title}`,
            value: `${line.quantity.toLocaleString('vi-VN')} ${unitName[line.unit]}`,
          })),
        ]}
        action={
          request.orderId ? (
            <ActionLink to={`/quan-tri/don-hang/${request.orderId}`}>Mở đơn hàng</ActionLink>
          ) : active ? (
            <ActionLink to="#phuong-an">Lập phương án</ActionLink>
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
      />
      <section className={styles.panel}>
        <h2>Các chào giá</h2>
        <QuoteComparisonTable request={request} />
      </section>
      <section className={styles.panel} id="phuong-an">
        <h2>Phương án cung ứng</h2>
        <QueryContent query={plans}>
          {(items) => (
            <>
              {active && !hasDraft && <PlanForm request={request} />}
              {items.length ? (
                <ul className={styles.list}>
                  {items.map((plan) => (
                    <li key={plan.id}>
                      <PlanView plan={plan} />
                      {active && plan.status === 'draft' && (
                        <>
                          <Disclosure summary="Sửa phương án">
                            <PlanForm request={request} plan={plan} />
                          </Disclosure>
                          <Command
                            endpoint={`/api/admin/plans/${plan.id}/send`}
                            label="Gửi phương án cho khách"
                            confirm="Phương án được gửi cho khách mua duyệt và không sửa được nữa."
                            body={{ version: plan.version }}
                          />
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty title="Chưa có phương án">
                  {active
                    ? 'Nhập số lượng cho từng nhà vườn và lưu phương án.'
                    : 'Chờ khách mua nhờ điều phối.'}
                </Empty>
              )}
            </>
          )}
        </QueryContent>
      </section>
      <RequestProgress request={request} />
      <RequestSummaryPanel request={request} />
    </>
  );
}

interface SuggestedPlan {
  lines: { bidId: string; quantity: number }[];
  shortfall: number;
  quantity: number;
}

function PlanForm(props: { request: RequestDetail; plan?: Plan }) {
  return (props.request.lineItems?.length ?? 0) > 1 ? (
    <MultiLinePlanForm {...props} />
  ) : (
    <LegacyPlanForm {...props} />
  );
}

function MultiLinePlanForm({ request, plan }: { request: RequestDetail; plan?: Plan }) {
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
  const write = useWrite((data: FormData) =>
    apiFetch<Plan>(
      plan ? `/api/admin/plans/${plan.id}` : `${adminRequests}/${request.id}/plans`,
      json(plan ? 'PUT' : 'POST', {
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
      }),
    ),
  );
  return (
    <form
      onInput={(event) => syncEntered(event.currentTarget)}
      onChange={(event) => syncEntered(event.currentTarget)}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      <div className={capStyles.live} role="status">
        <strong>
          Tạm tính{' '}
          {money(
            bids.reduce(
              (n, b) =>
                n +
                (b.lineItems ?? []).reduce(
                  (v, q) => v + (entered[b.id + ':' + q.rfqLineItemId] ?? 0) * Number(q.unitPrice),
                  0,
                ),
              0,
            ),
          )}
        </strong>
        {lines.map((l) => {
          const left = l.quantity - bids.reduce((n, b) => n + (entered[b.id + ':' + l.id] ?? 0), 0);
          return (
            <span key={l.id}>
              {l.title} · {left < 0 ? 'Vượt' : 'Còn'} {Math.abs(left).toLocaleString('vi-VN')}{' '}
              {unitName[l.unit]}
            </span>
          );
        })}
      </div>
      {lines.map((line) => {
        const allocatedLine = bids.reduce(
          (sum, bid) => sum + (entered[`${bid.id}:${line.id}`] ?? 0),
          0,
        );
        const linePct =
          line.quantity > 0 ? Math.min(100, Math.round((allocatedLine / line.quantity) * 100)) : 0;
        const overDemand = allocatedLine > line.quantity;
        return (
          <fieldset className={styles.grid} key={line.id}>
            <legend>
              {line.title} · {line.quantity.toLocaleString('vi-VN')} {unitName[line.unit]}
            </legend>
            <div className={`${styles.full} ${capStyles.capRow}`}>
              <div className={capStyles.track}>
                <span
                  className={overDemand ? capStyles.fillOver : capStyles.fill}
                  style={{ width: `${linePct}%` }}
                />
              </div>
              <p className={overDemand ? capStyles.warn : capStyles.meta}>
                Đã phân bổ: {allocatedLine.toLocaleString('vi-VN')} /{' '}
                {line.quantity.toLocaleString('vi-VN')} {unitName[line.unit]} ({linePct}%)
                {overDemand
                  ? ' · Cảnh báo vượt nhu cầu dòng hoa'
                  : allocatedLine < line.quantity
                    ? ` · Còn thiếu ${(line.quantity - allocatedLine).toLocaleString('vi-VN')} ${unitName[line.unit]}`
                    : ''}
              </p>
            </div>
            {bids.flatMap((bid) => {
              const quote = bid.lineItems?.find((row) => row.rfqLineItemId === line.id);
              if (!quote) return [];
              const val = entered[`${bid.id}:${line.id}`] ?? 0;
              const capPct =
                quote.maxQuantity > 0
                  ? Math.min(100, Math.round((val / quote.maxQuantity) * 100))
                  : 0;
              const overBid = val > quote.maxQuantity;
              return (
                <div key={bid.id} className={capStyles.capRow}>
                  <Control
                    type="number"
                    name={bid.id + ':' + line.id}
                    label={bid.artisan!.name}
                    min={0}
                    max={quote.maxQuantity}
                    defaultValue={
                      plan?.lines.find(
                        (item) => item.bidId === bid.id && item.rfqLineItemId === line.id,
                      )?.quantity
                    }
                    hint={`Tối đa ${quote.maxQuantity} · ${money(Number(quote.unitPrice))} / ${unitName[line.unit]} · Hiệu lực đến ${date(bid.validUntil)}`}
                  />
                  <div className={capStyles.track}>
                    <span
                      className={
                        overBid
                          ? capStyles.fillOver
                          : capPct > 85
                            ? capStyles.fillWarn
                            : capStyles.fill
                      }
                      style={{ width: `${capPct}%` }}
                    />
                  </div>
                  <p className={overBid ? capStyles.warn : capStyles.meta}>
                    Năng lực chào: {val.toLocaleString('vi-VN')} /{' '}
                    {quote.maxQuantity.toLocaleString('vi-VN')} ({capPct}%)
                    {overBid ? ' · Vượt mức chào tối đa' : ''}
                  </p>
                </div>
              );
            })}
          </fieldset>
        );
      })}
      <Control
        as="textarea"
        name="note"
        label="Ghi chú phương án"
        maxLength={1000}
        defaultValue={plan?.note}
        hint="Giải thích khi phương án còn thiếu số lượng."
      />
      <Feedback error={write.error} />
      <Button type="submit" busy={write.isPending}>
        Lưu phương án
      </Button>
    </form>
  );
}

function LegacyPlanForm({ request, plan }: { request: RequestDetail; plan?: Plan }) {
  const [suggest, setSuggest] = useState(false);
  const [quantities, setQuantities] = useState(() =>
    Object.fromEntries(plan?.lines.map(({ bidId, quantity }) => [bidId, quantity]) ?? []),
  );
  const query = useWorkspaceQuery<SuggestedPlan>(
    `${adminRequests}/${request.id}/plan-suggestion`,
    suggest,
  );
  const bids = request.bids.filter((bid) => bid.status === 'submitted' && bid.artisan);
  const activeLines = bids.filter((bid) => (quantities[bid.id] ?? 0) > 0);
  const total = activeLines.reduce((sum, bid) => sum + (quantities[bid.id] ?? 0), 0);
  const value = activeLines.reduce(
    (sum, bid) => sum + (quantities[bid.id] ?? 0) * bid.unitPrice,
    0,
  );
  const incomplete = total > 0 && total < (request.quantity ?? 0);
  const [totalError, setTotalError] = useState<string>();
  const unit = unitName[request.unit ?? ''];
  const write = useWrite((data: FormData) =>
    apiFetch<Plan>(
      plan ? `/api/admin/plans/${plan.id}` : `${adminRequests}/${request.id}/plans`,
      json(plan ? 'PUT' : 'POST', {
        note: data.get('note') || null,
        lines: activeLines.map((bid) => ({ bidId: bid.id, quantity: quantities[bid.id] })),
        ...(plan ? { version: plan.version } : {}),
      }),
    ),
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
      onSubmit={(event) => {
        // Nút luôn bấm được: tổng không hợp lệ thì nêu lỗi tại chỗ và đưa tiêu điểm về ô số lượng, không vô hiệu nút.
        const problem =
          total < 1
            ? 'Nhập số lượng cho ít nhất một nhà vườn.'
            : total > (request.quantity ?? 0)
              ? `Tổng ${total.toLocaleString('vi-VN')} ${unit} vượt số lượng yêu cầu (${request.quantity?.toLocaleString('vi-VN')} ${unit}). Giảm số lượng của một nhà vườn.`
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
      <Button
        type="button"
        tone="quiet"
        disabled={write.isPending}
        onClick={() => setSuggest(true)}
      >
        Xem gợi ý phân bổ
      </Button>
      {suggest && (
        <QueryContent
          query={query}
          empty={(data) => !data.lines.length}
          emptyTitle="Chưa có phương án gợi ý"
          next="Kiểm tra các chào giá còn hiệu lực."
        >
          {(data) => (
            <div className={styles.actions}>
              <p>
                Gợi ý {data.lines.length} nhà vườn ·{' '}
                {data.shortfall
                  ? `Thiếu ${data.shortfall.toLocaleString('vi-VN')} ${unit}`
                  : 'Đủ số lượng'}{' '}
                · Chưa áp dụng
                {data.lines.map((row) => (
                  <span key={row.bidId} className={capStyles.preview}>
                    {bids.find((b) => b.id === row.bidId)?.artisan?.name} ·{' '}
                    {row.quantity.toLocaleString('vi-VN')} {unit}
                  </span>
                ))}
              </p>
              <Button
                type="button"
                tone="secondary"
                disabled={write.isPending}
                onClick={() => {
                  setTotalError(undefined);
                  setQuantities(
                    Object.fromEntries(data.lines.map(({ bidId, quantity }) => [bidId, quantity])),
                  );
                  setSuggest(false);
                }}
              >
                Điền số lượng gợi ý
              </Button>
            </div>
          )}
        </QueryContent>
      )}
      <div className={capStyles.live}>
        <strong>Tạm tính {money(value)}</strong>
        <span>
          {total > (request.quantity ?? 0) ? 'Vượt' : 'Còn'}{' '}
          {Math.abs((request.quantity ?? 0) - total).toLocaleString('vi-VN')}{' '}
          {unitName[request.unit ?? '']}
        </span>
      </div>
      <div className={styles.grid}>
        {bids.map((bid) => {
          const line = activeLines.findIndex((row) => row.id === bid.id);
          const field = line >= 0 ? `lines.${line}.quantity` : `unused.${bid.id}`;
          const val = quantities[bid.id] ?? 0;
          const capPct =
            bid.quantity > 0 ? Math.min(100, Math.round((val / bid.quantity) * 100)) : 0;
          const overBid = val > bid.quantity;
          return (
            <div key={`${bid.id}-${suggest ? 'preview' : 'edit'}`} className={capStyles.capRow}>
              <Control
                {...input}
                label={`Số lượng · ${bid.artisan!.name}`}
                name={field}
                hint={`Tối đa ${bid.quantity.toLocaleString('vi-VN')} · ${money(bid.unitPrice)} / ${unitName[request.unit ?? '']} · Hiệu lực đến ${date(bid.validUntil)}`}
                type="number"
                min={0}
                max={bid.quantity}
                defaultValue={quantities[bid.id] ?? 0}
                onChange={(event) => {
                  setTotalError(undefined);
                  setQuantities((old) => ({ ...old, [bid.id]: Number(event.target.value) }));
                }}
              />
              <div className={capStyles.track}>
                <span
                  className={
                    overBid ? capStyles.fillOver : capPct > 85 ? capStyles.fillWarn : capStyles.fill
                  }
                  style={{ width: `${capPct}%` }}
                />
              </div>
              <p className={overBid ? capStyles.warn : capStyles.meta}>
                Năng lực vườn: {val.toLocaleString('vi-VN')} /{' '}
                {bid.quantity.toLocaleString('vi-VN')} ({capPct}%)
                {overBid ? ' · Vượt mức chào của vườn' : ''}
              </p>
            </div>
          );
        })}
        <div className={styles.full}>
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
        </div>
      </div>
      <div className={capStyles.summaryBox}>
        {(() => {
          const reqQty = request.quantity ?? 0;
          const reqPct = reqQty > 0 ? Math.min(100, Math.round((total / reqQty) * 100)) : 0;
          const overReq = reqQty > 0 && total > reqQty;
          return (
            <div className={capStyles.track}>
              <span
                className={overReq ? capStyles.fillOver : capStyles.fill}
                style={{ width: `${reqPct}%` }}
              />
            </div>
          );
        })()}
        <p role="status">
          <strong>
            {total.toLocaleString('vi-VN')} / {request.quantity?.toLocaleString('vi-VN')}{' '}
            {unitName[request.unit ?? '']}
          </strong>{' '}
          · {money(value)}
          {incomplete ? ' · Cung ứng một phần' : ''}
        </p>
      </div>
      {(totalError || !!write.fields.lines?.length) && (
        <p role="alert" className={styles.danger}>
          {totalError ?? write.fields.lines?.join(' ')}
        </p>
      )}
      <Feedback error={write.error} success={write.isSuccess ? 'Đã lưu phương án.' : undefined} />
      <Button disabled={write.isPending}>{write.isPending ? 'Đang lưu…' : 'Lưu phương án'}</Button>
    </form>
  );
}
