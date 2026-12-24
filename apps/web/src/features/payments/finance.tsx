import { Icon } from '../../components/icons';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { dismissOnBackdrop } from '../../components/light-dismiss';
import { Tabs } from '../../components/tabs';
import { ActionLink, Button, Notice, Photo, StatusPill } from '../../components/ui';
import uiStyles from '../../components/ui.module.css';
import { dateTime } from '../../lib/format';
import type { Page } from '../../lib/types';
import { FINANCE_ROLES } from '../auth/api';
import { Protected } from '../auth/pages';
import { TwoFactor, useFactorStatus } from '../auth/two-factor';

import {
  ListFilters,
  ListPager,
  useListParams,
  useSyncedState,
  useWorkspaceQuery,
} from '../workspace/data';
import { DataTable, type Column } from '../workspace/data-table';
import { Command, Control } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import {
  milestones,
  payoutStates,
  payoutTone,
  providers,
  transactionStates,
  transactionTone,
  type FinanceData,
  type Invoice,
  type Transaction,
} from './api';
import { vnd } from './commercial';
import { AdminRefunds } from './refunds';
import styles from './finance.module.css';
import workspaceStyles from '../workspace/workspace.module.css';

const LEDGER_SIZE = 20;
const views = ['bien-lai', 'rut-tien', 'hoan-tien', 'hoa-don', 'giao-dich'] as const;
type View = (typeof views)[number];

type Receipt = FinanceData['manual'][number] & { proof: NonNullable<unknown> };
const waiting = (payout: { status: string }) =>
  payout.status === 'requested' || payout.status === 'approved';

export function FinancePage() {
  return (
    <Protected roles={[...FINANCE_ROLES]}>
      <Finance />
    </Protected>
  );
}

function Finance() {
  const query = useWorkspaceQuery<FinanceData>('/api/admin/finance');
  const [params, setParams] = useSearchParams();
  const requested = params.get('muc') as View;
  const view: View = views.includes(requested) ? requested : 'bien-lai';
  return (
    <Workspace title="Tài chính">
      <FactorBanner />
      <QueryContent query={query}>
        {(data) => {
          const receipts = data.manual.filter((item): item is Receipt => Boolean(item.proof));
          return (
            <div className={styles.queues}>
              <Tabs
                label="Hàng chờ tài chính"
                selected={view}
                onSelect={(next) => setParams({ muc: next }, { replace: true })}
                tabs={[
                  { id: 'bien-lai', label: 'Biên lai chờ đối soát', count: data.manualTotal },
                  {
                    id: 'rut-tien',
                    label: 'Rút tiền chờ duyệt',
                    count: data.payoutsPendingTotal,
                  },
                  { id: 'hoan-tien', label: 'Hoàn tiền', count: data.refundsPendingTotal },
                  { id: 'hoa-don', label: 'Hóa đơn GTGT', count: data.invoices.length },
                  { id: 'giao-dich', label: 'Sổ giao dịch' },
                ]}
              >
                {view === 'bien-lai' && <Receipts receipts={receipts} />}
                {view === 'rut-tien' && <Payouts payouts={data.payouts} />}
                {view === 'hoan-tien' && <AdminRefunds />}
                {view === 'hoa-don' && <Invoices invoices={data.invoices} />}
                {view === 'giao-dich' && <TransactionLedger />}
              </Tabs>
            </div>
          );
        }}
      </QueryContent>
    </Workspace>
  );
}

/** Chỉ chiếm chỗ khi phiên còn phải xác thực; sau đó thu lại thành một dòng. */
function FactorBanner() {
  const status = useFactorStatus();
  if (!status.data) return null;
  if (status.data.verified)
    return <p className={styles.verified}>Phiên này đã được xác thực hai bước.</p>;
  if (!status.data.enabled) {
    return (
      <div className={styles.factorBar} role="status">
        <Icon name="alertTriangle" />
        <p>
          <strong>Cần thiết lập xác thực hai bước (2FA)</strong> trước khi duyệt biên lai, duyệt rút
          tiền hay ghi nhận chi.
        </p>
        <ActionLink to="/tai-khoan?muc=bao-mat#xac-thuc-hai-buoc" tone="secondary">
          Thiết lập xác thực hai bước
        </ActionLink>
      </div>
    );
  }
  return (
    <Notice tone="info" title="Duyệt và chi tiền cần xác thực hai bước">
      <TwoFactor inline />
    </Notice>
  );
}

const receiptColumns: Column<Receipt>[] = [
  { key: 'ref', header: 'Mã tham chiếu', title: true, cell: (item) => item.paymentRef },
  { key: 'type', header: 'Khoản', cell: (item) => milestones[item.type] },
  { key: 'at', header: 'Tạo lúc', nowrap: true, cell: (item) => dateTime(item.createdAt) },
  { key: 'amount', header: 'Số tiền', numeric: true, cell: (item) => vnd(item.amountVnd) },
];

function Receipts({ receipts }: { receipts: Receipt[] }) {
  const [selectedId, select] = useState<string>();
  const selected = receipts.find((item) => item.id === selectedId);
  return (
    <>
      <DataTable
        label="Biên lai chờ đối soát"
        columns={receiptColumns}
        rows={receipts}
        rowKey={(item) => item.id}
        actionsBelow
        rowActions={(item) => (
          <Button
            type="button"
            tone="secondary"
            aria-label={`Xem biên lai ${item.paymentRef}`}
            onClick={() => select(item.id)}
          >
            Xem biên lai
          </Button>
        )}
        emptyIcon="checkCircle"
        emptyTitle="Chưa có biên lai chờ đối soát"
        emptyText="Biên lai khách tải lên nằm ở đây cho đến khi được xác nhận hoặc từ chối."
      />
      {selected && <ReceiptPanel receipt={selected} close={() => select(undefined)} />}
    </>
  );
}

function ReceiptPanel({ receipt, close }: { receipt: Receipt; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  const proof = receipt.proof!;
  return (
    <dialog
      ref={dialog}
      {...{ closedby: 'any' }}
      className={`${uiStyles.dialog} ${styles.sheet}`}
      aria-labelledby="receipt-title"
      onClick={dismissOnBackdrop}
      onClose={(event) => {
        // Hộp thoại xác nhận lồng bên trong cũng phát `close` theo cây React.
        if (event.target === event.currentTarget) close();
      }}
    >
      <h2 id="receipt-title">Biên lai {receipt.paymentRef}</h2>
      <dl className={styles.facts}>
        <dt>Số tiền phải khớp</dt>
        <dd className={styles.amount}>{vnd(receipt.amountVnd)}</dd>
        <dt>Khoản</dt>
        <dd>{milestones[receipt.type]}</dd>
      </dl>
      <a className={styles.proof} href={proof.large} target="_blank" rel="noreferrer">
        <Photo media={proof} alt={`Ảnh biên lai ${receipt.paymentRef}`} large eager />
        <span>
          <Icon name="navigate" />
          Mở ảnh gốc trong thẻ mới
        </span>
      </a>
      <div className={styles.sheetActions}>
        <Button type="button" tone="quiet" onClick={() => dialog.current?.close()}>
          Đóng
        </Button>
        <Command
          endpoint={`/api/admin/payments/${receipt.id}/reject`}
          label="Từ chối biên lai"
          reason="required"
          reasonField={{
            key: 'reason',
            label: 'Lý do từ chối',
            min: 5,
            max: 300,
            hint: 'Khách sẽ đọc được lý do này.',
          }}
          confirm="Chỉ từ chối khi tài khoản không có khoản tiền này hoặc ảnh không đọc được. Khách được báo và nộp lại được."
          danger
          dialogFields
        />
        <Command
          endpoint={`/api/admin/payments/${receipt.id}/verify`}
          label="Xác nhận đã nhận tiền"
          confirm="Chỉ xác nhận sau khi thấy tiền trong tài khoản. Tiền được ghi vào ký quỹ của đơn; nếu đơn không còn nhận khoản này thì chuyển sang hàng chờ hoàn cho khách."
          primary
          dialogFields
        />
      </div>
    </dialog>
  );
}

type QueuedPayout = FinanceData['payouts'][number];
const payoutColumns: Column<QueuedPayout>[] = [
  {
    key: 'farm',
    header: 'Nhà vườn và tài khoản nhận',
    title: true,
    cell: (item) => (
      <>
        {item.farmName}
        {item.bankSnapshot && (
          <span className={styles.sub}>
            {item.bankSnapshot.bankCode} {item.bankSnapshot.bankAccountNumber},{' '}
            {item.bankSnapshot.bankAccountHolder}
          </span>
        )}
      </>
    ),
  },
  { key: 'at', header: 'Yêu cầu lúc', cell: (item) => dateTime(item.createdAt) },
  { key: 'amount', header: 'Số tiền', numeric: true, cell: (item) => vnd(item.amountVnd) },
  {
    key: 'status',
    header: 'Trạng thái',
    bare: true,
    cell: (item) => (
      <div className={styles.state}>
        <StatusPill status={payoutTone[item.status]!} label={payoutStates[item.status]} />
        {item.bankRefCode && <span className={styles.sub}>Mã giao dịch {item.bankRefCode}</span>}
        {item.rejectReason && <span className={styles.sub}>Lý do: {item.rejectReason}</span>}
      </div>
    ),
  },
];

function PayoutActions({ item }: { item: QueuedPayout }) {
  if (!waiting(item)) return null;
  const endpoint = `/api/admin/payouts/${item.id}/transition`;
  return (
    <div className={styles.rowButtons}>
      {item.status === 'requested' ? (
        <Command
          endpoint={endpoint}
          body={{ status: 'approved' }}
          label="Duyệt rút tiền"
          confirm={`Duyệt ${vnd(item.amountVnd)} cho ${item.farmName} để chuyển khoản theo tài khoản đã lưu.`}
          primary
          dialogFields
        />
      ) : (
        <Command
          endpoint={endpoint}
          body={{ status: 'paid' }}
          label="Ghi nhận đã chuyển tiền"
          confirm={`Chỉ ghi nhận sau khi ngân hàng đã chuyển ${vnd(item.amountVnd)} cho ${item.farmName}.`}
          extra={(errors) => (
            <Control name="bankRefCode" label="Mã giao dịch ngân hàng" errors={errors} required />
          )}
          collect={(values) => ({ bankRefCode: String(values.get('bankRefCode')).trim() })}
          primary
          dialogFields
        />
      )}
      <Command
        endpoint={endpoint}
        body={{ status: 'rejected' }}
        label="Từ chối rút tiền"
        reason="required"
        reasonField={{
          key: 'reason',
          label: 'Lý do từ chối',
          min: 1,
          hint: 'Nhà vườn đọc được lý do này trong ví.',
        }}
        confirm="Khoản đã giữ sẽ quay lại số dư khả dụng của nhà vườn."
        danger
      />
    </div>
  );
}

function Payouts({ payouts }: { payouts: QueuedPayout[] }) {
  return (
    <DataTable
      label="Yêu cầu rút tiền"
      pageSize={15}
      columns={payoutColumns}
      rows={payouts}
      rowKey={(item) => item.id}
      rowTone={(item) => (waiting(item) ? 'turn' : undefined)}
      actionsBelow
      rowActions={(item) => <PayoutActions item={item} />}
      emptyIcon="checkCircle"
      emptyTitle="Chưa có yêu cầu rút tiền"
      emptyText="Khi nhà vườn gửi yêu cầu rút số dư khả dụng, danh sách chờ duyệt sẽ hiển thị tại đây."
    />
  );
}

const invoiceColumns: Column<Invoice>[] = [
  {
    key: 'number',
    header: 'Số chứng từ',
    title: true,
    cell: (item) => item.invoiceNumber,
  },
  { key: 'amount', header: 'Số tiền', numeric: true, cell: (item) => vnd(item.amountVnd) },
];

function Invoices({ invoices }: { invoices: Invoice[] }) {
  return (
    <DataTable
      label="Yêu cầu hóa đơn GTGT"
      columns={invoiceColumns}
      rows={invoices}
      rowKey={(item) => item.id}
      actionsBelow
      rowActions={(item) => (
        <div className={styles.downloads}>
          <a href={`/api/invoices/${item.id}`} download>
            Tải PDF<span className={styles.srOnly}> số {item.invoiceNumber}</span>
          </a>
          <a href={`/api/invoices/${item.id}?format=json`} download>
            Tải JSON<span className={styles.srOnly}> số {item.invoiceNumber}</span>
          </a>
        </div>
      )}
      emptyIcon="fileText"
      emptyTitle="Chưa có yêu cầu hóa đơn GTGT"
      emptyText="Yêu cầu xuất hóa đơn GTGT từ đơn hàng hoàn tất sẽ hiển thị tại đây."
    />
  );
}

const transactionColumns: Column<Transaction>[] = [
  { key: 'ref', header: 'Mã tham chiếu', title: true, cell: (item) => item.paymentRef },
  { key: 'type', header: 'Khoản', cell: (item) => milestones[item.type] },
  { key: 'provider', header: 'Phương thức', cell: (item) => providers[item.provider] },
  { key: 'at', header: 'Thời điểm', cell: (item) => dateTime(item.createdAt) },
  { key: 'amount', header: 'Số tiền', numeric: true, cell: (item) => vnd(item.amountVnd) },
  {
    key: 'status',
    header: 'Trạng thái',
    bare: true,
    cell: (item) => (
      <StatusPill status={transactionTone(item.status)} label={transactionStates[item.status]} />
    ),
  },
];

/** Lọc và phân trang ở máy chủ; bộ lọc nằm trên URL cạnh `muc=giao-dich`. */
function TransactionLedger() {
  const { params, setParams, page } = useListParams();
  const search = params.get('tim') ?? '';
  const status = params.get('trang-thai') ?? '';
  const provider = params.get('phuong-thuc') ?? '';
  const [providerDraft, setProviderDraft] = useSyncedState(provider);
  const filter = new URLSearchParams({ page: String(page), pageSize: String(LEDGER_SIZE) });
  if (status) filter.set('status', status);
  if (provider) filter.set('provider', provider);
  if (search) filter.set('q', search);
  const query = useWorkspaceQuery<Page<Transaction>>(`/api/admin/finance/transactions?${filter}`);
  const filtered = Boolean(search || status || provider);

  const without = (key: string) => () => {
    const next = new URLSearchParams(params);
    next.delete(key);
    next.delete('trang');
    setParams(next);
  };
  const chips = [
    ...(search ? [{ key: 'q', label: `Mã: ${search}`, onRemove: without('tim') }] : []),
    ...(status
      ? [
          {
            key: 'status',
            label: `Trạng thái: ${transactionStates[status] ?? status}`,
            onRemove: without('trang-thai'),
          },
        ]
      : []),
    ...(provider
      ? [
          {
            key: 'provider',
            label: `Phương thức: ${providers[provider as keyof typeof providers] ?? provider}`,
            onRemove: without('phuong-thuc'),
          },
        ]
      : []),
  ];

  return (
    <section className={`${workspaceStyles.panel} ${styles.ledger}`} aria-label="Sổ giao dịch">
      <ListFilters
        search={search}
        searchPlaceholder="Nhập mã tham chiếu thanh toán…"
        statuses={transactionStates}
        initialStatus={status}
        chips={chips}
        onClear={() => setParams({ muc: 'giao-dich' })}
        onFilter={(values, options) => {
          const next = new URLSearchParams({ muc: 'giao-dich' });
          const q = String(values.get('q') ?? '').trim();
          if (q) next.set('tim', q);
          if (values.get('status')) next.set('trang-thai', String(values.get('status')));
          if (values.get('provider')) next.set('phuong-thuc', String(values.get('provider')));
          setParams(next, options);
        }}
      >
        <Control
          as="select"
          name="provider"
          label="Phương thức"
          value={providerDraft}
          onChange={(event) => setProviderDraft(event.target.value)}
        >
          <option value="">Tất cả phương thức</option>
          {Object.entries(providers).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Control>
      </ListFilters>
      <QueryContent query={query}>
        {({ items }) => (
          <DataTable
            label="Sổ giao dịch"
            columns={transactionColumns}
            rows={items}
            rowKey={(item) => item.id}
            emptyIcon="fileText"
            emptyTitle={filtered ? 'Không có giao dịch khớp bộ lọc' : 'Chưa có giao dịch'}
            emptyText={
              filtered
                ? 'Thử xóa bộ lọc hoặc đổi mã tham chiếu để xem các giao dịch khác.'
                : 'Giao dịch thanh toán sẽ xuất hiện tại đây khi khách tạo yêu cầu trả tiền.'
            }
          />
        )}
      </QueryContent>
      {query.data && (
        <ListPager
          page={page}
          size={LEDGER_SIZE}
          total={query.data.total}
          totalLabel="giao dịch"
          onChange={(value) => {
            const next = new URLSearchParams(params);
            next.set('trang', String(value));
            setParams(next);
          }}
        />
      )}
      <div>
        <ActionLink tone="quiet" to="/quan-tri/phan-anh">
          Xem quyết định khiếu nại cần quyết toán
        </ActionLink>
      </div>
    </section>
  );
}
