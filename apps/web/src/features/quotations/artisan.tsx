import { BatchPicker } from '../traceability/batch-picker';
import { detailFromList } from '../../lib/list-navigation';
import {
  QuotedFlowers,
  RequestedFlowers,
  RevisionPanel,
  SpecificationQuote,
  contactFacts,
} from './rfq-lines';
import { FactList } from '../../components/fact-list';
import { ThreadAction } from '../messaging/thread-action';
import { useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { PhotoLightbox } from '../../components/photo-lightbox';
import { ActionLink, Button, StatusPill } from '../../components/ui';
import { date, money, unitName, vnDay } from '../../lib/format';
import { notify } from '../../lib/notify';
import { bundleHint } from '../../lib/quantity';
import type { Page } from '../../lib/types';
import { Protected } from '../auth/pages';
import { ListFilters, ListPager, useListParams, useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, MoneyControl, useWrite } from '../workspace/forms';
import { DetailLayout } from '../workspace/detail-layout';
import { QueryContent, Workspace } from '../workspace/layout';
import progressStyles from './progress.module.css';
import photos from './photos.module.css';
import artisanStyles from './artisan.module.css';
import styles from '../workspace/workspace.module.css';
import {
  bidStatus,
  invitationsPath,
  ownFarmError,
  requestStages,
  saveBid,
  type Bid,
  type RequestDetail,
  type RequestSummary,
} from './api';
import { DeadlineValue, EndReason, RequestSteps, stoppedStep } from './progress';
import { useListBack } from './request-table';
import { ActionMenu } from '../workspace/action-menu';
import { DataTable } from '../workspace/data-table';

const route = '/quan-ly/yeu-cau-nhan-duoc';
interface Invitation extends RequestSummary {
  myBidStatus: string | null;
  declined: boolean;
}
interface Received extends Omit<
  RequestDetail,
  'bids' | 'nextStep' | 'referenceProduct' | 'target'
> {
  myBid: Bid | null;
  /** Số cành mỗi bó của sản phẩm tham chiếu (null nếu không có); chỉ để gợi ý quy đổi bó ↔ cành. */
  referenceBundleSize: number | null;
  declined: boolean;
  declineReason: string | null;
  today: string;
}

export function ArtisanInvitationsPage() {
  return (
    <Protected farm={{}}>
      <Invitations />
    </Protected>
  );
}
export function ArtisanInvitationPage() {
  const { id = '' } = useParams();
  return (
    <Protected farm={{}}>
      <InvitationDetail key={id} id={id} />
    </Protected>
  );
}

function Invitations() {
  const { search } = useLocation();
  const { params, setParams, page } = useListParams();
  const status = params.get('trang-thai') ?? '';
  const filters = new URLSearchParams({ page: String(page) });
  if (status) filters.set('status', status);
  const query = useWorkspaceQuery<Page<Invitation>>(`${invitationsPath}?${filters}`);
  const stageMap: Record<string, string> = requestStages;
  const chips = status
    ? [
        {
          key: 'status',
          label: `Trạng thái: ${stageMap[status] ?? status}`,
          onRemove: () => setParams({}),
        },
      ]
    : [];
  return (
    <Workspace title="Yêu cầu báo giá nhận được">
      <section className={styles.panel}>
        <h2 data-list-title>Yêu cầu và chào giá của tôi</h2>
        <ListFilters
          statuses={requestStages}
          initialStatus={status}
          chips={chips}
          onClear={() => setParams({})}
          onFilter={(values, options) => {
            setParams(
              values.get('status') ? { 'trang-thai': String(values.get('status')) } : {},
              options,
            );
          }}
        />
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle={status ? 'Không tìm thấy yêu cầu' : 'Chưa có yêu cầu phù hợp'}
          next={
            status ? (
              <Button type="button" tone="secondary" onClick={() => setParams({})}>
                Bỏ lọc để xem tất cả
              </Button>
            ) : (
              'Yêu cầu khách gửi tới vườn sẽ xuất hiện ở đây.'
            )
          }
        >
          {({ items }) => (
            <DataTable
              label="Danh sách yêu cầu nhận được"
              rows={items}
              rowKey={(item) => item.id}
              rowHref={(item) => detailFromList(route, item.id, search)}
              columns={[
                {
                  key: 'title',
                  header: 'Yêu cầu',
                  title: true,
                  cell: (item) => item.title || 'Yêu cầu chưa đặt tên',
                },
                { key: 'code', header: 'Mã', nowrap: true, cell: (item) => item.code },
                {
                  key: 'quantity',
                  header: 'Số lượng',
                  numeric: true,
                  cell: (item) =>
                    item.quantity
                      ? `${item.quantity.toLocaleString('vi-VN')} ${unitName[item.unit ?? ''] ?? ''}`
                      : '—',
                },
                {
                  key: 'needed',
                  header: 'Khách cần',
                  nowrap: true,
                  cell: (item) => date(item.neededOn),
                },
                {
                  key: 'status',
                  header: 'Trạng thái',
                  cell: (item) => (
                    <StatusPill status={item.status} label={requestStages[item.status]} />
                  ),
                },
                {
                  key: 'bid',
                  header: 'Chào giá của tôi',
                  cell: (item) =>
                    item.declined ? (
                      <StatusPill status="rejected" label="Đã từ chối tham gia" />
                    ) : item.myBidStatus ? (
                      <StatusPill
                        status={item.myBidStatus}
                        label={bidStatus[item.myBidStatus] ?? item.myBidStatus}
                      />
                    ) : (
                      '—'
                    ),
                },
              ]}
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

function InvitationDetail({ id }: { id: string }) {
  const query = useWorkspaceQuery<Received>(`${invitationsPath}/${id}`);
  const back = useListBack(route);
  const source = new URLSearchParams(useLocation().search);
  const work =
    query.data?.orderId && source.get('tu') === 'phan-viec'
      ? detailFromList('/quan-ly/phan-viec', query.data.orderId, source.get('loc') ?? '')
      : null;
  return (
    <Workspace
      title={query.data?.title || 'Chi tiết yêu cầu nhận được'}
      back={work ? { to: work, label: 'Về phần việc' } : { to: back, label: 'Danh sách yêu cầu' }}
    >
      <QueryContent query={query}>
        {(request) => <InvitationContent request={request} />}
      </QueryContent>
    </Workspace>
  );
}

function InvitationContent({ request }: { request: Received }) {
  const bid = request.myBid;
  const endpoint = invitationsPath + '/' + request.id;
  const open = request.phase === 'receiving' && ['sent', 'bidding'].includes(request.status);
  const unit = unitName[request.unit ?? ''] ?? request.unit ?? '';
  const ended = request.status === 'cancelled' || request.status === 'unfulfilled';
  return (
    <DetailLayout
      aside={
        <>
          <section className={styles.panel}>
            <h2>Chào giá của tôi</h2>
            {bid ? (
              <>
                <FactList
                  min="8rem"
                  items={[
                    { label: 'Trạng thái', value: bidStatus[bid.status] ?? bid.status },
                    { label: 'Số lượng', value: `${bid.quantity.toLocaleString('vi-VN')} ${unit}` },
                    // Nhiều dòng hoa thì giá từng dòng nằm ở bảng bên dưới.
                    (request.lineItems?.length ?? 0) > 1
                      ? { label: 'Giá bạn đã chào', value: null }
                      : { label: 'Giá bạn đã chào', value: `${money(bid.unitPrice)} / ${unit}` },
                    { label: 'Tổng tiền', value: money(bid.total) },
                    { label: 'Giao ngày', value: date(bid.deliverableOn) },
                    { label: 'Hiệu lực đến', value: date(bid.validUntil) },
                  ]}
                />
                {bid.lateDelivery && <p className={styles.danger}>Giao sau ngày khách cần.</p>}
                {(request.lineItems?.length ?? 0) > 1 && (
                  <QuotedFlowers lines={request.lineItems ?? []} bid={bid} />
                )}
                <RevisionPanel request={request} bid={bid} farm />
                {bid.expiresBeforeDeadline && (
                  <p className={styles.danger} role="status">
                    <strong>Giá hết hiệu lực trước hạn mới</strong>. Hạn nhận chào giá đã được gia
                    hạn. Hãy lưu lại chào giá với ngày hết hiệu lực muộn hơn nếu bạn còn muốn chào.
                  </p>
                )}
              </>
            ) : !open && !request.declined ? (
              <p>Chưa có chào giá.</p>
            ) : null}
            {request.declined && (
              <p>Đã từ chối tham gia{request.declineReason ? ': ' + request.declineReason : ''}.</p>
            )}
            {open && (
              <>
                {(request.lineItems?.length ?? 0) > 1 ? (
                  <MultiLineBidForm request={request} />
                ) : (
                  <BidForm request={request} />
                )}
                <div className={artisanStyles.secondaryRow}>
                  <ActionMenu>
                    {bid?.status === 'submitted' && (
                      <Command
                        endpoint={endpoint + '/withdraw'}
                        label="Rút chào giá"
                        danger
                        confirm="Chào giá bị rút và khách mua không còn xem là chào giá đang hiệu lực. Bạn nộp lại được khi yêu cầu còn nhận chào giá."
                      />
                    )}
                    {!request.declined && (
                      <Command
                        endpoint={endpoint + '/decline'}
                        label="Từ chối tham gia"
                        danger
                        reason="optional"
                        confirm="Khách mua được báo bạn từ chối tham gia yêu cầu này. Thao tác này không hoàn tác được."
                      />
                    )}
                  </ActionMenu>
                </div>
              </>
            )}
            {request.orderId && bid?.status === 'chosen' && (
              <ActionLink to={`/quan-ly/phan-viec/${request.orderId}`}>
                Xem phần việc được giao
              </ActionLink>
            )}
          </section>
        </>
      }
    >
      <section className={styles.panel}>
        <h2>Tiến trình</h2>
        <RequestSteps
          status={request.status}
          stoppedAt={stoppedStep(request.status, undefined, bid ? 'bidding' : 'sent')}
        />
        <EndReason status={request.status} reason={request.cancelReason} />
        {ended && (
          <p className={styles.meta}>
            Bước dừng được suy từ dữ liệu bạn xem được; nhà vườn không xem được lịch sử đầy đủ.
          </p>
        )}
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHead}>
          <h2>Nội dung yêu cầu</h2>
          {!request.declined && (
            <ThreadAction
              label="Nhắn tin với khách mua"
              context={{ contextType: 'rfq_thread', contextId: request.id }}
            />
          )}
        </div>
        <section
          className={`${styles.briefGroup} ${progressStyles.brief}`}
          aria-labelledby="brief-need"
        >
          <h3 id="brief-need">Hàng cần</h3>
          <RequestedFlowers lines={request.lineItems} />
          <SpecificationQuote specification={request.specification} lines={request.lineItems} />
          <FactList
            items={[
              {
                label: 'Số lượng',
                value:
                  (request.quantity &&
                    bundleHint(
                      request.quantity,
                      request.unit ?? '',
                      request.referenceBundleSize,
                    )) ||
                  `${request.quantity?.toLocaleString('vi-VN')} ${unit}`,
              },
              {
                label: 'Đơn giá mong muốn',
                value: request.desiredUnitPrice != null ? money(request.desiredUnitPrice) : null,
              },
            ]}
          />
        </section>
        <section
          className={`${styles.briefGroup} ${progressStyles.brief}`}
          aria-labelledby="brief-delivery"
        >
          <h3 id="brief-delivery">Giao nhận &amp; liên hệ</h3>
          <FactList
            className={`${progressStyles.delivery} ${artisanStyles.deliveryFacts}`}
            min="12rem"
            items={[
              { label: 'Ngày cần giao', value: date(request.neededOn) },
              {
                label: 'Hạn chào giá',
                value: (
                  <DeadlineValue
                    deadline={request.bidDeadline}
                    original={request.originalBidDeadline}
                  />
                ),
              },
              { label: 'Khung giờ nhận ưu tiên', value: request.deliveryTimeSlot },
              {
                label: 'Nhận hàng',
                value:
                  request.receiveMethod === 'pickup' ? 'Nhận tại vườn' : request.deliveryAddress,
                wide: request.receiveMethod !== 'pickup',
              },
              ...contactFacts(request.contact).map((item) =>
                item.label === 'Email' ? { ...item, wide: true } : item,
              ),
            ]}
          />
        </section>
        {request.images.length > 0 && (
          <div className={photos.large}>
            <PhotoLightbox photos={request.images} label="Ảnh tham khảo" />
          </div>
        )}
      </section>
    </DetailLayout>
  );
}

function BidForm({ request }: { request: Received }) {
  const bid = request.myBid;
  const unit = unitName[request.unit ?? ''] ?? request.unit ?? 'đơn vị';
  const [price, setPrice] = useState(bid?.unitPrice ?? 0);
  const [quantity, setQuantity] = useState(bid?.quantity ?? 0);
  const write = useWrite(
    (values: FormData) =>
      saveBid(request.id, {
        unitPrice: Number(values.get('unitPrice')),
        quantity: Number(values.get('quantity')),
        deliverableOn: values.get('deliverableOn'),
        validUntil: values.get('validUntil'),
        note: values.get('note'),
        ...(bid ? { version: bid.version } : {}),
      }),
    () => notify.success('Đã lưu chào giá'),
  );
  const input = { errors: write.fields, disabled: write.isPending };
  return (
    <form
      className={artisanStyles.bidForm}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      <p className={artisanStyles.bidNote}>
        Khi chấp nhận chào giá, khách sẽ thấy địa chỉ vườn và số điện thoại của bạn.
      </p>
      <div className={artisanStyles.bidPair}>
        <MoneyControl
          {...input}
          name="unitPrice"
          label={`Đơn giá (đồng/${unit})`}
          max={100_000_000}
          required
          defaultValue={bid?.unitPrice}
          onAmount={(amount) => setPrice(amount ?? 0)}
        />
        <Control
          {...input}
          type="number"
          name="quantity"
          label={`Số lượng cung ứng (${unit})`}
          hint={
            [
              request.quantity
                ? `Tối đa ${request.quantity.toLocaleString('vi-VN')} ${unit}`
                : null,
              // Chỉ hiển thị: số lượng gửi đi vẫn tính theo đơn vị của yêu cầu.
              bundleHint(quantity, request.unit ?? '', request.referenceBundleSize),
              request.referenceBundleSize ? `1 bó = ${request.referenceBundleSize} cành` : null,
            ]
              .filter(Boolean)
              .join('. ') || undefined
          }
          liveHint
          min={1}
          max={request.quantity ?? undefined}
          required
          defaultValue={bid?.quantity}
          onChange={(event) => setQuantity(Number(event.target.value))}
        />
      </div>
      <div className={artisanStyles.bidPair}>
        <Control
          {...input}
          type="date"
          name="deliverableOn"
          label="Ngày giao được"
          min={request.today}
          required
          defaultValue={bid?.deliverableOn}
        />
        <Control
          {...input}
          type="date"
          name="validUntil"
          label="Ngày hết hiệu lực"
          hint={request.bidDeadline ? `Từ ${date(vnDay(request.bidDeadline))} trở đi.` : undefined}
          required
          defaultValue={
            bid && !bid.expiresBeforeDeadline
              ? bid.validUntil
              : request.bidDeadline
                ? vnDay(request.bidDeadline)
                : ''
          }
        />
      </div>
      <Control
        {...input}
        as="textarea"
        name="note"
        label="Ghi chú chào giá"
        maxLength={500}
        defaultValue={bid?.note}
      />
      <p className={artisanStyles.bidTotal} role="status">
        <span>Thành tiền dự kiến</span>
        <strong>{money(price * quantity)}</strong>
      </p>
      <Feedback error={ownFarmError(write.error)} />
      <Button className={artisanStyles.bidSubmit} busy={write.isPending} disabled={write.isPending}>
        {write.isPending
          ? 'Đang gửi…'
          : bid?.status === 'submitted'
            ? 'Lưu chào giá'
            : 'Gửi chào giá'}
      </Button>
    </form>
  );
}

function MultiLineBidForm({ request }: { request: Received }) {
  const bid = request.myBid;
  // Chỉ các dòng có nhập mới được gửi, nên vị trí `lineItems.N` của API phải đổi lại về dòng hoa đã gửi.
  const [sentLines, setSentLines] = useState<string[]>([]);
  const write = useWrite(
    (values: FormData) => {
      const lineItems = (request.lineItems ?? []).flatMap((line) => {
        const maxQuantity = Number(values.get('quantity-' + line.id));
        const unitPrice = Number(values.get('price-' + line.id));
        const batchId = values.get('batch-' + line.id) || null;
        return maxQuantity || unitPrice || batchId
          ? [{ rfqLineItemId: line.id, maxQuantity, unitPrice, batchId }]
          : [];
      });
      setSentLines(lineItems.map((item) => item.rfqLineItemId));
      return saveBid(request.id, {
        lineItems,
        deliverableOn: values.get('deliverableOn'),
        validUntil: values.get('validUntil'),
        note: values.get('note'),
        ...(bid ? { version: bid.version } : {}),
      });
    },
    undefined,
    (key) => {
      const match = /^lineItems\.(\d+)\.(maxQuantity|unitPrice)$/.exec(key);
      const lineId = match && sentLines[Number(match[1])];
      return lineId ? (match[2] === 'unitPrice' ? 'price-' : 'quantity-') + lineId : undefined;
    },
  );
  return (
    <form onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}>
      <p>
        Điền đơn giá và số lượng cho các dòng hoa vườn có thể cung ứng. Nếu chọn lô, vườn cam kết
        giao đúng lô đó khi khách chốt đơn.
      </p>
      {request.lineItems?.map((line) => {
        const quote = bid?.lineItems?.find((entry) => entry.rfqLineItemId === line.id);
        return (
          <fieldset key={line.id} className={styles.grid}>
            <legend>
              {line.title}, {line.quantity.toLocaleString('vi-VN')} {unitName[line.unit]}
            </legend>
            <Control
              type="number"
              name={'price-' + line.id}
              errors={write.fields}
              label="Đơn giá (đồng)"
              min={1}
              max={100_000_000}
              defaultValue={quote?.unitPrice}
            />
            <Control
              type="number"
              name={'quantity-' + line.id}
              errors={write.fields}
              label="Số lượng cung ứng"
              min={1}
              max={line.quantity}
              defaultValue={quote?.maxQuantity}
            />
            <BatchPicker
              name={'batch-' + line.id}
              title={line.title}
              initial={quote?.batchId}
              filter={{ categoryId: line.categoryId, unit: line.unit }}
            />
          </fieldset>
        );
      })}
      <Control
        type="date"
        name="deliverableOn"
        errors={write.fields}
        label="Ngày giao được"
        min={request.today}
        required
        defaultValue={bid?.deliverableOn}
      />
      <Control
        type="date"
        name="validUntil"
        errors={write.fields}
        label="Ngày hết hiệu lực"
        required
        defaultValue={
          bid?.validUntil ?? (request.bidDeadline ? vnDay(request.bidDeadline) : request.today)
        }
      />
      <Control
        name="note"
        label="Ghi chú"
        defaultValue={bid?.note}
        maxLength={500}
        errors={write.fields}
      />
      <Feedback error={ownFarmError(write.error)} />
      <Button className={artisanStyles.bidSubmit} type="submit" busy={write.isPending}>
        Gửi chào giá theo dòng hoa
      </Button>
    </form>
  );
}
