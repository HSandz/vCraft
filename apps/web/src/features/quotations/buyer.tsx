import { Disclosure } from '../../components/disclosure';
import { BidComparison, WaitingFarms } from './bid-comparison';
import { BuyerSplitMatrix, RequestedFlowers, SpecificationQuote, contactFacts } from './rfq-lines';
import { resolveBuyerBidCta } from './rfq-lines-model';
import { Link, useNavigate, useParams } from 'react-router';
import { Checkbox } from '../../components/controls';
import { Icon } from '../../components/icons';
import { PhotoLightbox } from '../../components/photo-lightbox';
import { FactList } from '../../components/fact-list';
import { ActionLink, Button, Empty, Notice, StatusPill } from '../../components/ui';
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
import { RequestTable, useListBack } from './request-table';
import { DetailLayout } from '../workspace/detail-layout';
import { QueryContent, Workspace } from '../workspace/layout';
import photos from './photos.module.css';
import progressStyles from './progress.module.css';
import { useBuyerWorkOverview } from '../workspace/work-items';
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
import {
  formatPlanShortfall,
  nextStepMentionsActor,
  planProgress,
  planUnitTotals,
} from './coverage';
import { CoveragePanel, showsCoverage } from './coverage-panel';
import { DeadlineValue, EndReason, RequestSteps, stoppedStep } from './progress';
import { ActionMenu } from '../workspace/action-menu';
import { PageStatusHeader } from '../workspace/page-status';

const wholesaleSteps = [
  ['Gửi yêu cầu', 'Ghi loại hoa, số lượng và ngày cần giao, rồi gửi tới các nhà vườn.'],
  ['Nhận chào giá', 'Nhà vườn gửi giá và số lượng cung ứng. Bạn so sánh các chào giá.'],
  ['Chốt và đặt cọc', 'Chọn một hoặc nhiều vườn, đặt cọc để vườn bắt đầu làm.'],
];

/** Chưa có yêu cầu nào: nói ngắn cách đặt sỉ trước khi tạo yêu cầu đầu tiên. */
function FirstRequest() {
  return (
    <div className={progressStyles.first}>
      <h2>Bạn chưa có yêu cầu nào</h2>
      <ol>
        {wholesaleSteps.map(([title, text]) => (
          <li key={title}>
            <strong>{title}</strong>
            <span>{text}</span>
          </li>
        ))}
      </ol>
      <ActionLink to={buyerRequests + '/tao'}>Tạo yêu cầu</ActionLink>
    </div>
  );
}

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
  const filtered = Boolean(q || status || turn);
  // Chưa từng tạo yêu cầu: chưa có gì để lọc, nút tạo nằm ngay sau ba bước hướng dẫn.
  const first = !filtered && query.data?.total === 0;
  const stageMap: Record<string, string> = requestStages;
  // 0 khi đang tải (chip ẩn), null khi nguồn số liệu lỗi.
  const count = (label: string) => {
    const tile = overview.tiles.find((item) => item.label === label);
    return tile?.error ? null : (tile?.count ?? 0);
  };
  const turnCount = count('Đến lượt bạn');
  const lateCount = count('Trễ hạn');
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
  ];
  return (
    <Workspace
      title="Yêu cầu báo giá"
      actions={first ? undefined : <ActionLink to={buyerRequests + '/tao'}>Tạo yêu cầu</ActionLink>}
    >
      <section className={styles.panel} aria-label="Yêu cầu báo giá của tôi">
        {!first && (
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
            <ul className={progressStyles.chips} aria-label="Tóm tắt công việc">
              {(turn || turnChecked || turnCount !== 0) && (
                <li>
                  <Checkbox
                    name="turn"
                    value="1"
                    aria-label="Chỉ yêu cầu đến lượt bạn"
                    label={
                      turnCount === null
                        ? 'Đến lượt bạn – Không tải được'
                        : `Đến lượt bạn ${turnCount}`
                    }
                    checked={turnChecked}
                    onChange={(event) => setTurnChecked(event.target.checked)}
                  />
                </li>
              )}
              {lateCount !== 0 && (
                <li className={progressStyles.elsewhere}>
                  <ActionLink to="/don-hang?tre-han=1" tone="secondary">
                    {lateCount === null
                      ? 'Trễ hạn – Không tải được'
                      : `${lateCount} đơn sỉ trễ hạn`}
                    <Icon name="arrowRight" />
                  </ActionLink>
                </li>
              )}
            </ul>
          </ListFilters>
        )}
        {Boolean(overview.error) && (
          <Notice
            tone="error"
            action={
              <Button type="button" tone="quiet" onClick={overview.retry}>
                Thử lại
              </Button>
            }
          >
            Không tải được một số số liệu tổng quan.
          </Notice>
        )}
        <QueryContent
          query={query}
          empty={(data) => !data.items.length && (filtered || data.total > 0)}
          emptyTitle={filtered ? 'Không tìm thấy yêu cầu' : 'Trang này không có yêu cầu'}
          next={
            filtered ? (
              <Button
                type="button"
                tone="secondary"
                onClick={() => setParams(new URLSearchParams())}
              >
                Bỏ lọc để xem tất cả
              </Button>
            ) : (
              <ActionLink to={buyerRequests + '/tao'}>Tạo yêu cầu</ActionLink>
            )
          }
        >
          {({ items }) =>
            items.length ? (
              <RequestTable
                label="Danh sách yêu cầu báo giá"
                route={buyerRequests}
                items={items}
                audience="buyer"
              />
            ) : (
              <FirstRequest />
            )
          }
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
  const back = useListBack(buyerRequests);
  return (
    <Workspace
      title={query.data?.title || 'Chi tiết yêu cầu báo giá'}
      back={{ to: back, label: 'Danh sách yêu cầu' }}
    >
      <QueryContent query={query}>
        {(request) =>
          request.status === 'draft' ? (
            // Bản nháp chỉ cần bước đang điền; vòng đời sáu mốc nằm trong phần xem thêm của biểu mẫu.
            <DraftEditor draft={request} />
          ) : (
            <DetailLayout asideFirst aside={<BuyerRequestHeader request={request} />}>
              {/* Khi có khối đáp ứng theo loại hoa, phần quyết định đứng trước tiến trình. */}
              {!showsCoverage(request) && <StepsPanel request={request} />}
              <RequestDecisions request={request} />
              {showsCoverage(request) && <StepsPanel request={request} />}
              <RequestSummaryPanel request={request} />
            </DetailLayout>
          )
        }
      </QueryContent>
    </Workspace>
  );
}

function StepsPanel({ request }: { request: RequestDetail }) {
  return (
    <section className={styles.panel} aria-labelledby="request-steps">
      <h2 id="request-steps">Tiến trình</h2>
      <Steps request={request} />
    </section>
  );
}

const nextActors: Record<string, string> = {
  buyer: 'Khách mua',
  artisan: 'Nhà vườn',
  admin: 'Ban quản lý',
};

/** Bước tiếp theo: dạng gọn trong dải trạng thái (`inline`) hoặc khối Notice. */
export function NextStep({
  request,
  inline = false,
}: {
  request: RequestDetail;
  inline?: boolean;
}) {
  const actor = nextActors[request.nextStep.actor ?? ''];
  const text =
    request.scope === 'targeted' && request.status === 'bidding'
      ? 'Khách mua xem chào giá và có thể chấp nhận một chào giá đủ số lượng.'
      : request.nextStep.text;
  // Câu của API thường đã nêu người làm (“Khách mua…”, “Các nhà vườn…”, “BQL…”): không lặp lần hai.
  const named = nextStepMentionsActor(request.nextStep.actor, text);
  if (inline)
    return (
      <p>
        <strong>Bước tiếp theo{actor && !named ? ` (${actor.toLowerCase()})` : ''}</strong>
        <br />
        {text}
      </p>
    );
  return (
    <Notice tone="info" title="Bước tiếp theo">
      {actor && !named && <strong>{actor}: </strong>}
      {text}
    </Notice>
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
  const bidCta = resolveBuyerBidCta(request, showsCoverage(request));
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
        ) : bidCta ? (
          <>
            {jump('#chao-gia', bidCta.primaryLabel)}
            {bidCta.splitLabel && (
              <a href="#chia-don" className={`${controls.button} ${controls.secondary}`}>
                {bidCta.splitLabel}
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
            icon="copy"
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
      <NextStep request={request} inline />
    </PageStatusHeader>
  );
}

export function ProgressDetails({ request }: { request: RequestDetail }) {
  return (
    <Disclosure summary="Xem đủ sáu bước">
      <Steps request={request} />
    </Disclosure>
  );
}

export function RequestSummaryPanel({ request }: { request: RequestDetail }) {
  const quantity =
    (request.quantity &&
      bundleHint(request.quantity, request.unit ?? '', request.referenceProduct?.bundleSize)) ||
    `${request.quantity?.toLocaleString('vi-VN')} ${unitName[request.unit ?? '']}`;
  return (
    <section className={styles.panel}>
      <h2>Nội dung yêu cầu</h2>
      <section className={styles.briefGroup} aria-labelledby="brief-need">
        <h3 id="brief-need">Hàng cần</h3>
        <RequestedFlowers lines={request.lineItems} />
        <SpecificationQuote specification={request.specification} lines={request.lineItems} />
        <FactList
          items={[
            { label: 'Phân loại', value: request.categoryName },
            { label: 'Số lượng', value: quantity },
            {
              label: 'Sản phẩm tham chiếu',
              value: request.referenceProduct && (
                <Link to={`/hoa/${request.referenceProduct.slug}`}>
                  {request.referenceProduct.name}
                </Link>
              ),
            },
            {
              label: 'Đơn giá mong muốn',
              value: request.desiredUnitPrice ? money(request.desiredUnitPrice) : null,
            },
            { label: 'Phạm vi', value: request.target?.name || 'Các nhà vườn phù hợp' },
          ]}
        />
      </section>
      <section className={styles.briefGroup} aria-labelledby="brief-delivery">
        <h3 id="brief-delivery">Giao nhận &amp; liên hệ</h3>
        <FactList
          min="16rem"
          items={[
            { label: 'Ngày cần giao', value: date(request.neededOn) },
            {
              label: 'Hạn nhận chào giá',
              value: (
                <DeadlineValue
                  deadline={request.bidDeadline}
                  original={request.originalBidDeadline}
                  empty="Chưa đặt"
                />
              ),
            },
            { label: 'Khung giờ nhận ưu tiên', value: request.deliveryTimeSlot },
            {
              label: 'Nhận hoa',
              value: request.receiveMethod === 'pickup' ? 'Nhận tại vườn' : request.deliveryAddress,
              wide:
                request.receiveMethod !== 'pickup' && (request.deliveryAddress?.length ?? 0) > 32,
            },
            ...contactFacts(request.contact),
          ]}
        />
      </section>
      <div className={photos.large}>
        <PhotoLightbox photos={request.images} label="Ảnh tham khảo" />
      </div>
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
  const coverage = showsCoverage(request);
  const coordinate = canDecide &&
    live &&
    request.scope === 'general' &&
    !request.coordinationRequestedAt && (
      <Command
        endpoint={endpoint + '/request-coordination'}
        label="Nhờ BQL điều phối"
        confirm="Yêu cầu được chuyển cho Ban quản lý lập phương án cung ứng để bạn duyệt. Không rút lại được."
      />
    );
  return (
    <>
      {coverage && <CoveragePanel request={request} coordinate={coordinate} />}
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
        <div className={progressStyles.footer}>
          {canDecide && live && request.phase === 'receiving' && (
            <Command
              endpoint={endpoint + '/close-bidding'}
              label="Đóng nhận chào giá"
              confirm="Yêu cầu không nhận thêm chào giá mới và không mở lại được."
            />
          )}
          {!coverage && coordinate}
        </div>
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
            {plans.map((plan) => {
              const progress = planProgress(plan, request);
              const shortfall = formatPlanShortfall(progress);
              return (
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
                              <li>Tổng số lượng: {planUnitTotals(plan)}</li>
                              <li>
                                {plan.partial
                                  ? shortfall
                                    ? `Thiếu ${shortfall} so với yêu cầu`
                                    : 'Chưa đủ số lượng yêu cầu'
                                  : 'Đủ số lượng yêu cầu'}
                              </li>
                              <li>
                                Tổng giá trị: <strong>{money(plan.totalValue)}</strong>
                              </li>
                            </ul>
                            <p>
                              Phương án được chốt: hệ thống tạo đơn hàng và giao phần việc cho các
                              nhà vườn trong phương án. Không hoàn tác được.
                            </p>
                          </>
                        }
                        confirmText={
                          plan.partial
                            ? shortfall
                              ? `Tôi chấp nhận thiếu ${shortfall}.`
                              : 'Tôi chấp nhận cung ứng một phần.'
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
              );
            })}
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
        {statuses[plan.status] ?? plan.status}, {planUnitTotals(plan)},{' '}
        <strong>{money(plan.totalValue)}</strong>
      </p>
      {plan.note && <p>{plan.note}</p>}
      {plan.rejectReason && <p>{plan.rejectReason}</p>}
      <ul className={styles.list}>
        {plan.lines.map((line) => (
          <li key={line.id}>
            {line.artisan?.name}
            {line.title && ', ' + line.title}: {line.quantity.toLocaleString('vi-VN')}{' '}
            {unitName[line.unit ?? plan.unit]} × {money(line.unitPrice)} = {money(line.total)}, giao{' '}
            {date(line.deliverableOn)}
            {line.late ? ', sau ngày khách cần' : ''}
          </li>
        ))}
      </ul>
    </>
  );
}
