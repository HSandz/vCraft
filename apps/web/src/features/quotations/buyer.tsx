import { Disclosure } from '../../components/disclosure';
import { BidComparison, WaitingFarms } from './bid-comparison';
import { BuyerSplitMatrix, RequestedFlowers } from './rfq-lines';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Checkbox } from '../../components/controls';
import { PhotoLightbox } from '../../components/photo-lightbox';
import { ActionLink, Empty, Notice, StatusPill } from '../../components/ui';
import controls from '../../components/ui.module.css';
import { dateTime, date, dayTimeInVietnam, money, unitName } from '../../lib/format';
import { bundleHint } from '../../lib/quantity';
import type { Page } from '../../lib/types';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import {
  ListFilters,
  ListPager,
  useListParams,
  useSyncedState,
  useWorkspaceQuery,
} from '../workspace/data';
import { Command, Control } from '../workspace/forms';
import { RequestTable } from './request-table';
import { QueryContent, Workspace } from '../workspace/layout';
import { useBuyerWorkOverview } from '../workspace/work-items';
import { BuyerOverviewTiles } from '../workspace/overview';
import styles from '../workspace/workspace.module.css';
import {
  buyerRequests,
  quotePath,
  requestStages,
  type Plan,
  type RequestDetail,
  type RequestSummary,
} from './api';
import { DraftEditor, NewDraft } from './draft';
import { DeadlineValue, EndReason, RequestSteps, stoppedStep } from './progress';
import { ActionMenu } from '../workspace/action-menu';
import { PageStatusHeader } from '../workspace/page-status';

export function BuyerRequestsPage() {
  return (
    <Protected roles={['member']}>
      <RequestList />
    </Protected>
  );
}

function RequestList() {
  const overview = useBuyerWorkOverview(useSession().data?.user);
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
      <BuyerOverviewTiles {...overview} />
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
          {({ items }) => (
            <RequestTable
              label="Danh sách yêu cầu báo giá"
              route={buyerRequests}
              items={items}
              highlightBuyerTurn
            />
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
    <Protected roles={['member']}>
      <NewDraft />
    </Protected>
  );
}

export function BuyerRequestPage() {
  const { id = '' } = useParams();
  return (
    <Protected roles={['member']}>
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
      back={{ to: buyerRequests, label: 'Danh sách yêu cầu' }}
    >
      <QueryContent query={query}>
        {(request) => (
          <>
            {params.get('da-gui') === '1' && request.status !== 'draft' && (
              <Notice tone="success">Đã gửi yêu cầu báo giá.</Notice>
            )}
            {request.status === 'draft' ? (
              <>
                <RequestProgress request={request} />
                <DraftEditor draft={request} />
              </>
            ) : (
              <>
                <BuyerRequestHeader request={request} />
                <section className={styles.panel} aria-labelledby="request-steps">
                  <h2 id="request-steps">Tiến trình</h2>
                  <Steps request={request} />
                </section>
                <RequestDecisions request={request} />
                <RequestSummaryPanel request={request} />
              </>
            )}
          </>
        )}
      </QueryContent>
    </Workspace>
  );
}

const nextActors: Record<string, string> = {
  buyer: 'Khách mua',
  artisan: 'Nhà vườn',
  admin: 'Ban quản lý',
};

function NextStep({ request }: { request: RequestDetail }) {
  const actor = nextActors[request.nextStep.actor ?? ''];
  const text =
    request.scope === 'targeted' && request.status === 'bidding'
      ? 'Khách mua xem chào giá và có thể chấp nhận một chào giá đủ số lượng.'
      : request.nextStep.text;
  return (
    <>
      {actor && (
        <p>
          <strong>Người thực hiện tiếp theo</strong> · {actor}
        </p>
      )}
      <p>{text}</p>
    </>
  );
}

function Steps({ request }: { request: RequestDetail }) {
  return (
    <>
      <RequestSteps
        status={request.status}
        stoppedAt={stoppedStep(
          request.status,
          request.history,
          request.bids.length ? 'bidding' : 'sent',
        )}
      />
      <EndReason status={request.status} reason={request.cancelReason} />
    </>
  );
}

function BuyerRequestHeader({ request }: { request: RequestDetail }) {
  const navigate = useNavigate();
  const endpoint = `${quotePath}/${request.id}`;
  const open = ['sent', 'bidding'].includes(request.status);
  const live = request.bids.filter((bid) => bid.status === 'submitted').length;
  const jump = (to: string, label: string) => (
    <a href={to} className={`${controls.button} ${controls.primary}`}>
      {label}
    </a>
  );
  return (
    <PageStatusHeader
      status={
        <>
          <StatusPill status={request.status} label={requestStages[request.status]} />
          {request.phase === 'closed' && (
            <StatusPill status="closed" label="Đã đóng nhận chào giá" />
          )}
        </>
      }
      deadline={
        request.bidDeadline
          ? {
              label: 'Hạn nhận chào giá',
              at: request.bidDeadline,
              done: !open || request.phase !== 'receiving',
            }
          : undefined
      }
      facts={[
        { label: 'Mã yêu cầu', value: request.code },
        { label: 'Cần giao', value: date(request.neededOn) },
        { label: 'Chào giá đang hiệu lực', value: live },
      ]}
      action={
        request.orderId ? (
          <ActionLink to={`/don-hang/${request.orderId}`}>Xem đơn hàng</ActionLink>
        ) : request.awaitingPlanId ? (
          jump('#phuong-an', 'Xem phương án chờ duyệt')
        ) : request.status === 'bidding' && live > 0 ? (
          <>
            {jump('#chao-gia', `So sánh ${live} chào giá`)}
            {Boolean(request.lineItems?.length) && (
              <a href="#chia-don" className={`${controls.button} ${controls.secondary}`}>
                Chia đơn theo loại hoa
              </a>
            )}
          </>
        ) : undefined
      }
      menu={
        <ActionMenu>
          <Command
            endpoint={endpoint + '/duplicate'}
            label="Sao chép thành bản nháp"
            after={(data) => {
              if (data && typeof data === 'object' && 'id' in data)
                navigate(`${buyerRequests}/${data.id}`);
            }}
          />
          {open && (
            <Command
              endpoint={endpoint + '/cancel'}
              label="Hủy yêu cầu"
              reason="optional"
              danger
              confirm="Yêu cầu bị hủy, mọi chào giá và phương án đang mở hết hiệu lực, các nhà vườn liên quan được báo. Không hoàn tác được."
            />
          )}
        </ActionMenu>
      }
    >
      <NextStep request={request} />
    </PageStatusHeader>
  );
}

export function RequestProgress({ request }: { request: RequestDetail }) {
  return (
    <section className={styles.panel}>
      <h2>Tiến trình</h2>
      <p>
        {request.code} ·{' '}
        <StatusPill status={request.status} label={requestStages[request.status]} />
        {request.phase === 'closed' ? ' · Đã đóng nhận chào giá' : ''}
      </p>
      <NextStep request={request} />
      <Steps request={request} />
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
      <PhotoLightbox photos={request.images} label="Ảnh tham khảo" />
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
      <section className={styles.panel} id="chao-gia">
        <h2>Chào giá</h2>
        {!request.bids.length ? (
          <Empty title="Chưa có chào giá">
            Khi nhà vườn gửi chào giá, bạn có thể xem quy cách cung ứng và đơn giá tại đây.
          </Empty>
        ) : (
          <BidComparison request={request} onOrder={openOrder} />
        )}
        <WaitingFarms request={request} />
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
        <div id="phuong-an">
          <BuyerPlans request={request} afterAccept={openOrder} />
        </div>
      )}
      <BuyerSplitMatrix request={request} onOrder={openOrder} />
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
    <Disclosure summary="Gia hạn nhận chào giá">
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
    </Disclosure>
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
                      danger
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
