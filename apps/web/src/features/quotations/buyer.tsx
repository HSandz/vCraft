import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ActionLink, Empty } from '../../components/ui';
import { date, money, unitName } from '../../lib/format';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import styles from '../workspace/workspace.module.css';
import {
  bidStatus,
  buyerRequests,
  quotePath,
  requestStages,
  type Plan,
  type RequestDetail,
  type RequestSummary,
} from './api';
import { DraftEditor, NewDraft } from './draft';

export function BuyerRequestsPage() {
  return (
    <Protected roles={['buyer']}>
      <RequestList />
    </Protected>
  );
}

function RequestList() {
  const { params, setParams, page } = useListParams();
  const q = params.get('tim') ?? '';
  const status = params.get('trang-thai') ?? '';
  const filters = new URLSearchParams({ page: String(page) });
  if (q) filters.set('q', q);
  if (status) filters.set('status', status);
  const query = useWorkspaceQuery<Page<RequestSummary>>(`${quotePath}?${filters}`);
  return (
    <Workspace
      title="Yêu cầu báo giá"
      actions={<ActionLink to={buyerRequests + '/tao'}>Tạo yêu cầu</ActionLink>}
    >
      <section className={styles.panel} aria-label="Yêu cầu báo giá của tôi">
        <ListFilters
          key={q + status}
          search={q}
          statuses={requestStages}
          initialStatus={status}
          onFilter={(values) => {
            const next = new URLSearchParams();
            const search = String(values.get('q') ?? '').trim();
            const state = String(values.get('status') ?? '');
            if (search) next.set('tim', search);
            if (state) next.set('trang-thai', state);
            setParams(next);
          }}
        />
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Không tìm thấy yêu cầu"
          next={<Link to={buyerRequests + '/tao'}>Tạo yêu cầu báo giá mới</Link>}
        >
          {(data) => (
            <ul className={styles.list}>
              {data.items.map((request) => (
                <li key={request.id}>
                  <Link to={`${buyerRequests}/${request.id}`}>
                    {request.title || 'Yêu cầu chưa đặt tên'}
                  </Link>
                  <p className={styles.meta}>
                    {request.code} · {request.category || 'Chưa chọn loại hoa'}
                  </p>
                  <p>
                    <strong>{requestStages[request.status]}</strong>
                    {request.quantity
                      ? ` · ${request.quantity.toLocaleString('vi-VN')} ${unitName[request.unit ?? ''] ?? ''}`
                      : ''}
                    {request.liveBids ? ` · ${request.liveBids} chào giá` : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </QueryContent>
        {query.data && (
          <ListPager
            page={page}
            total={query.data.total}
            onChange={(value) =>
              setParams((old) => {
                const next = new URLSearchParams(old);
                next.set('trang', String(value));
                return next;
              })
            }
          />
        )}
      </section>
    </Workspace>
  );
}

export function NewRequestPage() {
  return (
    <Protected roles={['buyer']}>
      <NewDraft />
    </Protected>
  );
}

export function BuyerRequestPage() {
  const { id = '' } = useParams();
  return (
    <Protected roles={['buyer']}>
      <RequestLoader key={id} id={id} />
    </Protected>
  );
}

function RequestLoader({ id }: { id: string }) {
  const query = useWorkspaceQuery<RequestDetail>(`${quotePath}/${id}`);
  const [params] = useSearchParams();
  return (
    <Workspace
      title={query.data?.title || 'Chi tiết yêu cầu báo giá'}
      actions={
        <ActionLink to={buyerRequests} quiet>
          Danh sách yêu cầu
        </ActionLink>
      }
    >
      <QueryContent query={query}>
        {(request) => (
          <>
            <RequestProgress request={request} />
            {request.status === 'draft' ? (
              <DraftEditor draft={request} />
            ) : (
              <RequestSummaryPanel request={request} />
            )}
            {request.status !== 'draft' && <RequestDecisions request={request} />}
            {request.orderId && (
              <ActionLink to={`/don-hang/${request.orderId}`}>Xem đơn hàng</ActionLink>
            )}
            {params.get('da-gui') === '1' && request.status !== 'draft' && (
              <p role="status">Đã gửi yêu cầu báo giá.</p>
            )}
          </>
        )}
      </QueryContent>
    </Workspace>
  );
}

export function RequestProgress({ request }: { request: RequestDetail }) {
  const stages = Object.entries(requestStages).slice(0, 6);
  const actor = { buyer: 'Khách mua', artisan: 'Nhà vườn', admin: 'Ban quản lý' }[
    request.nextStep.actor ?? ''
  ];
  const afterBid =
    request.scope === 'targeted' && request.status === 'bidding'
      ? 'Khách mua xem chào giá và có thể chấp nhận một chào giá đủ số lượng.'
      : request.nextStep.text;
  return (
    <section className={styles.panel}>
      <h2>Tiến trình</h2>
      <p>
        {request.code} · <strong>{requestStages[request.status]}</strong>
        {request.phase === 'closed' ? ' · Đã đóng nhận chào giá' : ''}
      </p>
      <ol className={styles.steps}>
        {stages.map(([key, title], i) => (
          <li key={key} aria-current={key === request.status ? 'step' : undefined}>
            {i + 1}. {title}
          </li>
        ))}
      </ol>
      {actor && (
        <p>
          <strong>Người thực hiện tiếp theo</strong> · {actor}
        </p>
      )}
      <p>{afterBid}</p>
      {request.cancelReason && <p>{request.cancelReason}</p>}
    </section>
  );
}

export function RequestSummaryPanel({ request }: { request: RequestDetail }) {
  return (
    <section className={styles.panel}>
      <h2>Nội dung yêu cầu</h2>
      <p>{request.specification}</p>
      <dl className={styles.stats}>
        <dt>Phân loại</dt>
        <dd>{request.categoryName}</dd>
        <dt>Số lượng</dt>
        <dd>
          {request.quantity?.toLocaleString('vi-VN')} {unitName[request.unit ?? '']}
        </dd>
        <dt>Ngày cần giao</dt>
        <dd>{date(request.neededOn)}</dd>
        <dt>Hạn nhận chào giá</dt>
        <dd>
          {request.bidDeadline
            ? new Intl.DateTimeFormat('vi-VN', {
                dateStyle: 'short',
                timeStyle: 'short',
                timeZone: 'Asia/Ho_Chi_Minh',
              }).format(new Date(request.bidDeadline))
            : 'Chưa đặt'}
        </dd>
        <dt>Nhận hoa</dt>
        <dd>{request.receiveMethod === 'pickup' ? 'Nhận tại vườn' : request.deliveryAddress}</dd>
        <dt>Phạm vi</dt>
        <dd>{request.target?.name || 'Các nhà vườn phù hợp'}</dd>
        {request.referenceProduct && (
          <>
            <dt>Sản phẩm tham chiếu</dt>
            <dd>
              <Link to={`/hoa/${request.referenceProduct.slug}`}>
                {request.referenceProduct.name}
              </Link>
            </dd>
          </>
        )}
        {request.desiredUnitPrice && (
          <>
            <dt>Đơn giá mong muốn</dt>
            <dd>{money(request.desiredUnitPrice)}</dd>
          </>
        )}
        <dt>Liên hệ</dt>
        <dd>
          {[request.contact.name, request.contact.phone, request.contact.email]
            .filter(Boolean)
            .join(' · ')}
        </dd>
      </dl>
      {request.images.length > 0 && (
        <ul className={styles.list}>
          {request.images.map((img, i) => (
            <li key={img.id}>
              <a href={img.large}>Ảnh tham khảo {i + 1}</a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RequestDecisions({ request }: { request: RequestDetail }) {
  const navigate = useNavigate();
  const endpoint = `${quotePath}/${request.id}`;
  const canDecide = request.status === 'bidding';
  const live = request.bids.some((bid) => bid.status === 'submitted');
  const openOrder = (result: unknown) => {
    if (result && typeof result === 'object' && 'id' in result) navigate(`/don-hang/${result.id}`);
  };
  return (
    <>
      <section className={styles.panel}>
        <h2>Chào giá</h2>
        {!request.bids.length ? (
          <Empty title="Chưa có chào giá">
            Khi nhà vườn gửi chào giá, bạn có thể xem quy cách cung ứng và đơn giá tại đây.
          </Empty>
        ) : (
          <ul className={styles.list}>
            {request.bids.map((bid) => (
              <li key={bid.id}>
                <h3>{bid.artisan?.name ?? 'Nhà vườn'}</h3>
                <p>
                  {bid.quantity.toLocaleString('vi-VN')} {unitName[request.unit ?? '']} ·{' '}
                  {money(bid.unitPrice)} / {unitName[request.unit ?? '']}
                </p>
                <p>
                  <strong>{money(bid.total)}</strong> · {bidStatus[bid.status] ?? bid.status}
                </p>
                <p>
                  Ngày giao {date(bid.deliverableOn)} · Hiệu lực đến {date(bid.validUntil)}
                </p>
                {bid.lateDelivery && <p className={styles.danger}>Giao sau ngày khách cần</p>}
                {bid.note && <p>{bid.note}</p>}
                {canDecide && bid.status === 'submitted' && bid.coversRequest && (
                  <Command
                    endpoint={endpoint + '/accept-bid'}
                    label="Chấp nhận chào giá"
                    body={{ bidId: bid.id, bidVersion: bid.version }}
                    after={openOrder}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {canDecide && live && request.phase === 'receiving' && (
          <Command endpoint={endpoint + '/close-bidding'} label="Đóng nhận chào giá" />
        )}
        {canDecide && live && request.scope === 'general' && !request.coordinationRequestedAt && (
          <Command endpoint={endpoint + '/request-coordination'} label="Nhờ BQL điều phối" />
        )}
      </section>
      {(request.coordinationRequestedAt || request.awaitingPlanId) && (
        <BuyerPlans request={request} afterAccept={openOrder} />
      )}
      <section className={styles.panel}>
        <h2>Thao tác với yêu cầu</h2>
        {['sent', 'bidding'].includes(request.status) && (
          <Command endpoint={endpoint + '/cancel'} label="Hủy yêu cầu" reason="optional" danger />
        )}
        <Command
          endpoint={endpoint + '/duplicate'}
          label="Sao chép thành bản nháp"
          after={(data) => {
            if (data && typeof data === 'object' && 'id' in data)
              navigate(`${buyerRequests}/${data.id}`);
          }}
        />
      </section>
    </>
  );
}

function BuyerPlans({
  request,
  afterAccept,
}: {
  request: RequestDetail;
  afterAccept: (result: unknown) => void;
}) {
  const query = useWorkspaceQuery<Plan[]>(`${quotePath}/${request.id}/plans`);
  return (
    <section className={styles.panel}>
      <h2>Phương án cung ứng</h2>
      <QueryContent
        query={query}
        empty={(data) => !data.length}
        emptyTitle="Chưa có phương án"
        next="Phương án sẽ xuất hiện khi Ban quản lý gửi cho bạn."
      >
        {(plans) => (
          <ul className={styles.list}>
            {plans.map((plan) => (
              <li key={plan.id}>
                <PlanView plan={plan} />
                {plan.status === 'awaiting_buyer' && request.status === 'bidding' && (
                  <>
                    <Command
                      endpoint={`${quotePath}/${request.id}/accept-plan`}
                      label="Chấp nhận phương án"
                      confirmText={
                        plan.partial
                          ? `Tôi chấp nhận thiếu ${plan.shortfall.toLocaleString('vi-VN')} ${unitName[plan.unit]}.`
                          : undefined
                      }
                      body={{ planId: plan.id, planVersion: plan.version }}
                      after={afterAccept}
                    />
                    <Command
                      endpoint={`/api/plans/${plan.id}/reject`}
                      label="Từ chối phương án"
                      reason="required"
                      body={{ version: plan.version }}
                    />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </QueryContent>
    </section>
  );
}

export function PlanView({ plan }: { plan: Plan }) {
  const statuses: Record<string, string> = {
    draft: 'Nháp',
    awaiting_buyer: 'Chờ khách duyệt',
    accepted: 'Đã chấp nhận',
    rejected: 'Đã từ chối',
    superseded: 'Bị thay thế',
    expired: 'Hết hiệu lực',
  };
  return (
    <>
      <h3>{plan.partial ? 'Cung ứng một phần' : 'Cung ứng đủ số lượng'}</h3>
      <p>
        {statuses[plan.status] ?? plan.status} · {plan.totalQuantity.toLocaleString('vi-VN')}{' '}
        {unitName[plan.unit]} · <strong>{money(plan.totalValue)}</strong>
      </p>
      {plan.note && <p>{plan.note}</p>}
      {plan.rejectReason && <p>{plan.rejectReason}</p>}
      <ul className={styles.list}>
        {plan.lines.map((line) => (
          <li key={line.id}>
            {line.artisan?.name} · {line.quantity.toLocaleString('vi-VN')} {unitName[plan.unit]} ×{' '}
            {money(line.unitPrice)} = {money(line.total)} · Giao {date(line.deliverableOn)}
            {line.late ? ' · Giao sau ngày khách cần' : ''}
          </li>
        ))}
      </ul>
    </>
  );
}
