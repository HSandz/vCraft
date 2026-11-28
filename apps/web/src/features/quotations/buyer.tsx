import { BuyerSplitMatrix, QuotedFlowers, RequestedFlowers, RevisionPanel } from './rfq-lines';
import { ThreadAction } from '../messaging/thread-action';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Checkbox } from '../../components/controls';
import { ActionLink, Empty, ListRow, Notice, Photo, StatusPill } from '../../components/ui';
import { dateTime, date, dayTimeInVietnam, money, unitName } from '../../lib/format';
import { bundleHint } from '../../lib/quantity';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import {
  ListFilters,
  ListPager,
  useListParams,
  useSyncedState,
  useWorkspaceQuery,
} from '../workspace/data';
import { Command, Control } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import { BuyerOverviewTiles } from '../workspace/overview';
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
import { DeadlineValue, EndReason, RequestSteps, stoppedStep } from './progress';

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
  const turn = params.get('den-luot') === '1';
  const [turnChecked, setTurnChecked] = useSyncedState(turn);
  const filters = new URLSearchParams({ page: String(page) });
  if (q) filters.set('q', q);
  if (status) filters.set('status', status);
  if (turn) filters.set('turn', '1');
  const query = useWorkspaceQuery<Page<RequestSummary>>(`${quotePath}?${filters}`);
  const stageMap: Record<string, string> = requestStages;
  const chips = [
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
            label: `Trạng thái: ${stageMap[status] ?? status}`,
            onRemove: () => {
              const next = new URLSearchParams(params);
              next.delete('trang-thai');
              next.delete('trang');
              setParams(next);
            },
          },
        ]
      : []),
    ...(turn
      ? [
          {
            key: 'turn',
            label: 'Chỉ yêu cầu đến lượt bạn',
            onRemove: () => {
              const next = new URLSearchParams(params);
              next.delete('den-luot');
              next.delete('trang');
              setParams(next);
            },
          },
        ]
      : []),
  ];
  return (
    <Workspace
      title="Yêu cầu báo giá"
      actions={<ActionLink to={buyerRequests + '/tao'}>Tạo yêu cầu</ActionLink>}
    >
      <BuyerOverviewTiles />
      <section className={styles.panel} aria-label="Yêu cầu báo giá của tôi">
        <ListFilters
          search={q}
          statuses={requestStages}
          initialStatus={status}
          chips={chips}
          onClear={() => setParams(new URLSearchParams())}
          onFilter={(values, options) => {
            const next = new URLSearchParams();
            const search = String(values.get('q') ?? '').trim();
            const state = String(values.get('status') ?? '');
            if (search) next.set('tim', search);
            if (state) next.set('trang-thai', state);
            if (values.get('turn') === '1') next.set('den-luot', '1');
            setParams(next, options);
          }}
        >
          <Checkbox
            name="turn"
            value="1"
            label="Chỉ yêu cầu đến lượt bạn"
            checked={turnChecked}
            onChange={(event) => setTurnChecked(event.target.checked)}
          />
        </ListFilters>
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Không tìm thấy yêu cầu"
          next={<Link to={buyerRequests + '/tao'}>Tạo yêu cầu báo giá mới</Link>}
        >
          {(data) => (
            <ul className={styles.rowList}>
              {data.items.map((request) => (
                <ListRow
                  key={request.id}
                  accent={request.nextStep?.actor === 'buyer' ? 'turn' : undefined}
                  to={`${buyerRequests}/${request.id}`}
                  title={request.title || 'Yêu cầu chưa đặt tên'}
                  meta={
                    <>
                      {request.code} · {request.category || 'Chưa chọn loại hoa'}
                      {request.quantity
                        ? ` · ${request.quantity.toLocaleString('vi-VN')} ${unitName[request.unit ?? ''] ?? ''}`
                        : ''}
                      {request.liveBids ? ` · ${request.liveBids} chào giá` : ''}
                    </>
                  }
                  statuses={
                    <StatusPill status={request.status} label={requestStages[request.status]} />
                  }
                  right={
                    request.neededOn || (request.phase === 'receiving' && request.bidDeadline) ? (
                      <>
                        {request.neededOn && (
                          <span>
                            <strong>Cần giao</strong>
                            <br />
                            {date(request.neededOn)}
                          </span>
                        )}
                        {request.phase === 'receiving' && request.bidDeadline && (
                          <span>Hạn nhận chào giá {dateTime(request.bidDeadline)}</span>
                        )}
                      </>
                    ) : undefined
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
            {params.get('da-gui') === '1' && request.status !== 'draft' && (
              <Notice tone="success">Đã gửi yêu cầu báo giá.</Notice>
            )}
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
          </>
        )}
      </QueryContent>
    </Workspace>
  );
}

export function RequestProgress({ request }: { request: RequestDetail }) {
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
        {request.code} ·{' '}
        <StatusPill status={request.status} label={requestStages[request.status]} />
        {request.phase === 'closed' ? ' · Đã đóng nhận chào giá' : ''}
      </p>
      <RequestSteps
        status={request.status}
        stoppedAt={stoppedStep(
          request.status,
          request.history,
          request.bids.length ? 'bidding' : 'sent',
        )}
      />
      {actor && (
        <p>
          <strong>Người thực hiện tiếp theo</strong> · {actor}
        </p>
      )}
      <p>{afterBid}</p>
      <EndReason status={request.status} reason={request.cancelReason} />
    </section>
  );
}

export function RequestSummaryPanel({ request }: { request: RequestDetail }) {
  return (
    <section className={styles.panel}>
      <h2>Nội dung yêu cầu</h2>
      <RequestedFlowers lines={request.lineItems} />
      <p>{request.specification}</p>
      <dl className={styles.stats}>
        <dt>Phân loại</dt>
        <dd>{request.categoryName}</dd>
        <dt>Số lượng</dt>
        <dd>
          {(request.quantity &&
            bundleHint(
              request.quantity,
              request.unit ?? '',
              request.referenceProduct?.bundleSize,
            )) ||
            `${request.quantity?.toLocaleString('vi-VN')} ${unitName[request.unit ?? '']}`}
        </dd>
        <dt>Ngày cần giao</dt>
        <dd>{date(request.neededOn)}</dd>
        <dt>Hạn nhận chào giá</dt>
        <dd>
          <DeadlineValue
            deadline={request.bidDeadline}
            original={request.originalBidDeadline}
            empty="Chưa đặt"
          />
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
        {request.deliveryTimeSlot && (
          <>
            <dt>Khung giờ nhận ưu tiên</dt>
            <dd>{request.deliveryTimeSlot}</dd>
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
        <div className={styles.mediaGrid}>
          {request.images.map((img, i) => (
            <a href={img.large} target="_blank" rel="noreferrer" key={img.id}>
              <Photo media={img} alt={img.alt ?? `Ảnh tham khảo ${i + 1}`} />
            </a>
          ))}
        </div>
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
        {request.invitedFarms?.map((farm) => (
          <ThreadAction
            key={farm.id}
            label={`Nhắn tin với ${farm.name}`}
            context={{ contextType: 'rfq_thread', contextId: request.id, artisanId: farm.id }}
          />
        ))}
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
                {bid.expiresBeforeDeadline && (
                  <p className={styles.danger}>
                    <strong>Giá hết hiệu lực trước hạn mới</strong> · nhà vườn đã được báo để cập
                    nhật; bạn vẫn chấp nhận được đến hết ngày hiệu lực của chào giá.
                  </p>
                )}
                {bid.note && <p>{bid.note}</p>}
                {(request.lineItems?.length ?? 0) > 1 && (
                  <QuotedFlowers lines={request.lineItems ?? []} bid={bid} />
                )}
                <RevisionPanel request={request} bid={bid} />
                {canDecide && bid.status === 'submitted' && bid.coversRequest && (
                  <Command
                    endpoint={endpoint + '/accept-bid'}
                    label="Chấp nhận chào giá"
                    extra={
                      <label className={styles.check}>
                        <input type="checkbox" name="payUpfront" /> Thanh toán toàn bộ ngay sau khi
                        chấp nhận
                      </label>
                    }
                    collect={(values) => ({ payUpfront: values.get('payUpfront') === 'on' })}
                    confirm={
                      <>
                        <p>
                          Bạn chấp nhận chào giá của{' '}
                          <strong>{bid.artisan?.name ?? 'nhà vườn'}</strong>:
                        </p>
                        <ul>
                          <li>
                            Số lượng: {bid.quantity.toLocaleString('vi-VN')}{' '}
                            {unitName[request.unit ?? '']}
                          </li>
                          <li>
                            Đơn giá: {money(bid.unitPrice)} / {unitName[request.unit ?? '']}
                          </li>
                          <li>
                            Thành tiền: <strong>{money(bid.total)}</strong>
                          </li>
                        </ul>
                        <p>
                          Chào giá này được chọn và hệ thống tạo đơn hàng với nhà vườn này. Không
                          hoàn tác được.
                        </p>
                      </>
                    }
                    body={{ bidId: bid.id, bidVersion: bid.version }}
                    after={openOrder}
                  />
                )}
                {canDecide && bid.status === 'submitted' && !bid.coversRequest && (
                  <p>
                    Chào giá này chỉ đáp ứng một phần số lượng nên chưa chấp nhận trực tiếp.{' '}
                    {request.scope === 'general'
                      ? 'Bạn có thể nhờ BQL điều phối để gộp nhiều nhà vườn.'
                      : 'Với yêu cầu gửi trực tiếp, bạn có thể hủy yêu cầu hoặc tạo yêu cầu mới với số lượng phù hợp.'}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
        {['sent', 'bidding'].includes(request.status) && request.phase === 'receiving' && (
          <ExtendBidding request={request} />
        )}
        {canDecide && live && request.phase === 'receiving' && (
          <Command
            endpoint={endpoint + '/close-bidding'}
            label="Đóng nhận chào giá"
            confirm="Yêu cầu không nhận thêm chào giá mới và không mở lại được."
          />
        )}
        {canDecide && live && request.scope === 'general' && !request.coordinationRequestedAt && (
          <Command
            endpoint={endpoint + '/request-coordination'}
            label="Nhờ BQL điều phối"
            confirm="Yêu cầu được chuyển cho Ban quản lý lập phương án cung ứng để bạn duyệt. Không rút lại được."
          />
        )}
      </section>
      {(request.coordinationRequestedAt || request.awaitingPlanId) && (
        <BuyerPlans request={request} afterAccept={openOrder} />
      )}
      <BuyerSplitMatrix request={request} onOrder={openOrder} />
      <section className={styles.panel}>
        <h2>Thao tác với yêu cầu</h2>
        {['sent', 'bidding'].includes(request.status) && (
          <Command
            endpoint={endpoint + '/cancel'}
            label="Hủy yêu cầu"
            reason="optional"
            danger
            confirm="Yêu cầu bị hủy, mọi chào giá và phương án đang mở hết hiệu lực, các nhà vườn liên quan được báo. Không hoàn tác được."
          />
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

/**
 * QT-BG-20: gia hạn hạn nhận chào giá khi còn "Đang nhận". Ô giờ giới hạn trong khoảng (hạn hiện tại, hết ngày
 * cần giao]; máy chủ kiểm tra lại cùng quy tắc với lúc tạo yêu cầu và từ chối khi đã hết nhận.
 */
function ExtendBidding({ request }: { request: RequestDetail }) {
  const current = request.bidDeadline;
  if (!current) return null;
  const min = dayTimeInVietnam(new Date(Date.parse(current) + 60_000).toISOString());
  const max = request.neededOn ? `${request.neededOn}T23:59` : undefined;
  return (
    <details className={styles.fold}>
      <summary>Gia hạn nhận chào giá</summary>
      <Command
        endpoint={`${quotePath}/${request.id}/extend-bidding`}
        label="Gia hạn nhận chào giá"
        extra={(errors) => (
          <Control
            type="datetime-local"
            name="bidDeadline"
            label="Hạn nhận mới"
            hint={`Giờ Việt Nam. Hạn hiện tại ${dateTime(current)}; chọn muộn hơn, không quá hết ngày cần giao.`}
            min={min}
            max={max}
            required
            errors={errors}
          />
        )}
        collect={(values) => {
          const raw = String(values.get('bidDeadline') ?? '').trim();
          return raw ? { bidDeadline: new Date(`${raw}:00+07:00`).toISOString() } : {};
        }}
        confirm="Hạn nhận chào giá được dời muộn hơn và không rút ngắn lại được. Mọi nhà vườn được mời, kể cả người đã từ chối, được báo hạn mới."
      />
    </details>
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
                      extra={
                        <label className={styles.check}>
                          <input type="checkbox" name="payUpfront" /> Thanh toán toàn bộ ngay sau
                          khi chấp nhận
                        </label>
                      }
                      collect={(values) => ({ payUpfront: values.get('payUpfront') === 'on' })}
                      confirm={
                        <>
                          <p>Bạn chấp nhận phương án cung ứng:</p>
                          <ul>
                            <li>
                              Số nhà vườn:{' '}
                              {
                                new Set(plan.lines.map((line) => line.artisan?.slug ?? line.id))
                                  .size
                              }
                            </li>
                            <li>
                              Tổng số lượng: {plan.totalQuantity.toLocaleString('vi-VN')}{' '}
                              {unitName[plan.unit]}
                            </li>
                            <li>
                              {plan.partial
                                ? `Thiếu ${plan.shortfall.toLocaleString('vi-VN')} ${unitName[plan.unit]} so với yêu cầu`
                                : 'Đủ số lượng yêu cầu'}
                            </li>
                            <li>
                              Tổng giá trị: <strong>{money(plan.totalValue)}</strong>
                            </li>
                          </ul>
                          <p>
                            Phương án được chốt: hệ thống tạo đơn hàng và giao phần việc cho các nhà
                            vườn trong phương án. Không hoàn tác được.
                          </p>
                        </>
                      }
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
                      confirm="Phương án bị từ chối kèm lý do bạn nhập; Ban quản lý được báo để lập lại."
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
        {plan.lines.some((line) => line.rfqLineItemId) ? 'đơn vị theo dòng' : unitName[plan.unit]} ·{' '}
        <strong>{money(plan.totalValue)}</strong>
      </p>
      {plan.note && <p>{plan.note}</p>}
      {plan.rejectReason && <p>{plan.rejectReason}</p>}
      <ul className={styles.list}>
        {plan.lines.map((line) => (
          <li key={line.id}>
            {line.artisan?.name}
            {line.title && ' · ' + line.title} · {line.quantity.toLocaleString('vi-VN')}{' '}
            {unitName[line.unit ?? plan.unit]} × {money(line.unitPrice)} = {money(line.total)} ·
            Giao {date(line.deliverableOn)}
            {line.late ? ' · Giao sau ngày khách cần' : ''}
          </li>
        ))}
      </ul>
    </>
  );
}
