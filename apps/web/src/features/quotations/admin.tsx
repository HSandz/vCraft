import { COORDINATOR_ROLES } from '../auth/api';
import { useState } from 'react';
import { useParams } from 'react-router';
import { Checkbox } from '../../components/controls';
import { ActionLink, Button, Empty, ListRow, StatusPill } from '../../components/ui';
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
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import {
  bidStatus,
  quotePath,
  requestStages,
  type Plan,
  type RequestDetail,
  type RequestSummary,
} from './api';
import { PlanView, RequestProgress, RequestSummaryPanel } from './buyer';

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
          {({ items }) => (
            <ul className={styles.rowList}>
              {items.map((item) => (
                <ListRow
                  key={item.id}
                  to={`${route}/${item.id}`}
                  title={item.title || 'Yêu cầu chưa đặt tên'}
                  meta={
                    <>
                      {item.code} · {item.quantity?.toLocaleString('vi-VN')}{' '}
                      {unitName[item.unit ?? '']} · {item.liveBids} chào giá còn hiệu lực
                    </>
                  }
                  statuses={<StatusPill status={item.status} label={requestStages[item.status]} />}
                  right={
                    <span>
                      <strong>Cần giao</strong>
                      <br />
                      {date(item.neededOn)}
                    </span>
                  }
                />
              ))}
            </ul>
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
  return (
    <Workspace
      title={query.data?.title || 'Chi tiết điều phối'}
      actions={
        <ActionLink to={route} quiet>
          Danh sách điều phối
        </ActionLink>
      }
    >
      <QueryContent query={query}>{(request) => <Coordination request={request} />}</QueryContent>
    </Workspace>
  );
}
function Coordination({ request }: { request: RequestDetail }) {
  const plans = useWorkspaceQuery<Plan[]>(`${quotePath}/${request.id}/plans`);
  const active = Boolean(request.coordinationRequestedAt) && request.status === 'bidding';
  const openPlans = () => plans.data?.filter((plan) => plan.status === 'draft') ?? [];
  return (
    <>
      <RequestProgress request={request} />
      <RequestSummaryPanel request={request} />
      <section className={styles.panel}>
        <h2>Các chào giá</h2>
        {request.bids.length ? (
          <ul className={styles.list}>
            {request.bids.map((bid) => (
              <li key={bid.id}>
                <h3>{bid.artisan?.name ?? 'Nhà vườn'}</h3>
                <p>
                  {bid.quantity.toLocaleString('vi-VN')} {unitName[request.unit ?? '']} ·{' '}
                  {money(bid.unitPrice)} / {unitName[request.unit ?? '']} ·{' '}
                  {bidStatus[bid.status] ?? bid.status}
                </p>
                <p>
                  Giao {date(bid.deliverableOn)} · Hiệu lực đến {date(bid.validUntil)}
                  {bid.lateDelivery ? ' · Giao sau ngày khách cần' : ''}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="Chưa có chào giá">Chào giá của nhà vườn sẽ xuất hiện ở đây.</Empty>
        )}
      </section>
      <section className={styles.panel}>
        <h2>Phương án cung ứng</h2>
        <QueryContent query={plans}>
          {(items) => (
            <>
              {active && openPlans().length === 0 && <PlanForm request={request} />}
              {items.length ? (
                <ul className={styles.list}>
                  {items.map((plan) => (
                    <li key={plan.id}>
                      <PlanView plan={plan} />
                      {active && plan.status === 'draft' && (
                        <>
                          <details>
                            <summary>Sửa phương án</summary>
                            <PlanForm request={request} plan={plan} />
                          </details>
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
      {request.orderId && (
        <ActionLink to={`/quan-tri/don-hang/${request.orderId}`}>Mở đơn hàng</ActionLink>
      )}
      {['sent', 'bidding'].includes(request.status) && (
        <section className={styles.panel}>
          <h2>Xử lý yêu cầu</h2>
          <Command
            endpoint={`${adminRequests}/${request.id}/cancel`}
            label="Hủy yêu cầu"
            danger
            reason="required"
            confirm="Yêu cầu bị hủy, mọi chào giá và phương án đang mở hết hiệu lực, các bên liên quan được báo. Không hoàn tác được."
          />
        </section>
      )}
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
    <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
      {lines.map((line) => (
        <fieldset className={styles.grid} key={line.id}>
          <legend>
            {line.title} · {line.quantity.toLocaleString('vi-VN')} {unitName[line.unit]}
          </legend>
          {bids.flatMap((bid) => {
            const quote = bid.lineItems?.find((row) => row.rfqLineItemId === line.id);
            return quote ? (
              <Control
                key={bid.id}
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
                hint={`Tối đa ${quote.maxQuantity} · ${money(Number(quote.unitPrice))} / ${unitName[line.unit]}`}
              />
            ) : (
              []
            );
          })}
        </fieldset>
      ))}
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
                Gợi ý {data.lines.length} nhà vườn · Thiếu {data.shortfall.toLocaleString('vi-VN')}{' '}
                {unitName[request.unit ?? '']}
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
      <div className={styles.grid}>
        {bids.map((bid) => {
          const line = activeLines.findIndex((row) => row.id === bid.id);
          const field = line >= 0 ? `lines.${line}.quantity` : `unused.${bid.id}`;
          return (
            <Control
              key={`${bid.id}-${suggest ? 'preview' : 'edit'}`}
              {...input}
              label={`Số lượng · ${bid.artisan!.name}`}
              name={field}
              hint={`Tối đa ${bid.quantity.toLocaleString('vi-VN')} · ${money(bid.unitPrice)} / ${unitName[request.unit ?? '']}`}
              type="number"
              min={0}
              max={bid.quantity}
              defaultValue={quantities[bid.id] ?? 0}
              onChange={(event) => {
                setTotalError(undefined);
                setQuantities((old) => ({ ...old, [bid.id]: Number(event.target.value) }));
              }}
            />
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
      <p role="status">
        <strong>
          {total.toLocaleString('vi-VN')} / {request.quantity?.toLocaleString('vi-VN')}{' '}
          {unitName[request.unit ?? '']}
        </strong>{' '}
        · {money(value)}
        {incomplete ? ' · Cung ứng một phần' : ''}
      </p>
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
