import { Icon } from '../../components/icons';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { dismissOnBackdrop } from '../../components/light-dismiss';
import { PanelPresence, usePanelDialog } from '../../components/panel-presence';
import { Tabs } from '../../components/tabs';
import {
  ActionLink,
  Button,
  Notice,
  Photo,
  Segmented,
  SkeletonTable,
  StatusPill,
} from '../../components/ui';
import uiStyles from '../../components/ui.module.css';
import type { Page } from '../../lib/types';
import { FINANCE_ROLES } from '../auth/api';
import { Protected } from '../auth/pages';
import { TwoFactor, useFactorStatus } from '../auth/two-factor';
import {
  DateTimeCell,
  FactorGateBox,
  FactorStepUpDialog,
  FinanceCommand,
  PaymentRefCell,
} from './factor-gate';
import {
  filterAdminInvoices,
  invoicePeriodHint,
  payoutFactorCopy,
  resolveFactorGate,
  type FactorGateState,
} from './finance-rules';

import {
  ListFilters,
  ListPager,
  useListParams,
  useSyncedState,
  useWorkspaceQuery,
} from '../workspace/data';
import { DataTable, type Column } from '../workspace/data-table';
import { Control } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import {
  milestones,
  payoutStates,
  payoutTone,
  providers,
  transactionStates,
  transactionTone,
  type FinanceData,
  type AdminInvoice,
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

/** Chỉ chiếm chỗ khi phiên còn phải xác thực hoặc lỗi tải 2FA; khi hợp lệ thu lại thành một dòng. */
function FactorBanner() {
  const status = useFactorStatus();
  const gate = resolveFactorGate(status.data, status.isError);
  if (gate === 'loading') return null;
  if (gate === 'error') {
    return (
      <Notice
        tone="error"
        title="Không kiểm tra được trạng thái xác thực hai bước"
        action={
          <Button
            type="button"
            tone="secondary"
            busy={status.isFetching}
            onClick={() => void status.refetch()}
          >
            Kiểm tra lại 2FA
          </Button>
        }
      >
        {status.error?.message ||
          'Kết nối bị gián đoạn nên tạm khóa các lệnh duyệt và chi tiền. Hãy thử kiểm tra lại.'}
      </Notice>
    );
  }
  if (gate === 'ready')
    return <p className={styles.verified}>Phiên này đã được xác thực hai bước.</p>;
  if (gate === 'setup') {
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
  {
    key: 'ref',
    header: 'Mã tham chiếu',
    title: true,
    cell: (item) => <PaymentRefCell code={item.paymentRef} />,
  },
  { key: 'type', header: 'Khoản', cell: (item) => milestones[item.type] },
  {
    key: 'at',
    header: 'Tạo lúc',
    nowrap: true,
    cell: (item) => <DateTimeCell value={item.createdAt} />,
  },
  {
    key: 'amount',
    header: 'Số tiền',
    numeric: true,
    cell: (item) => <span className={styles.moneyCell}>{vnd(item.amountVnd)}</span>,
  },
];

function Receipts({ receipts }: { receipts: Receipt[] }) {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('bien-lai') ?? undefined;
  const selected = receipts.find((item) => item.id === selectedId);

  const select = (id: string | undefined) => {
    const next = new URLSearchParams(params);
    next.set('muc', 'bien-lai');
    if (id) next.set('bien-lai', id);
    else next.delete('bien-lai');
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if (selectedId && !selected) {
      const next = new URLSearchParams(params);
      next.delete('bien-lai');
      setParams(next, { replace: true });
    }
  }, [selectedId, selected, params, setParams]);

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
      <PanelPresence>
        {selected && (
          <ReceiptPanel key={selected.id} receipt={selected} close={() => select(undefined)} />
        )}
      </PanelPresence>
    </>
  );
}

function ReceiptPanel({ receipt, close }: { receipt: Receipt; close: () => void }) {
  const dialog = usePanelDialog(true, close);
  const factor = useFactorStatus();
  const gate = resolveFactorGate(factor.data, factor.isError);
  const [factorExpired, setFactorExpired] = useState(false);
  const proof = receipt.proof!;
  return (
    <dialog
      {...dialog}
      {...{ closedby: 'any' }}
      className={`${uiStyles.dialog} ${styles.sheet}`}
      aria-labelledby="receipt-title"
      onClick={dismissOnBackdrop}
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
          <Icon name="external" />
          Mở ảnh gốc trong thẻ mới
        </span>
      </a>
      {gate !== 'ready' && (
        <FactorGateBox
          state={gate}
          actionText="xác nhận hoặc từ chối biên lai này"
          expired={factorExpired}
          error={factor.error}
          retrying={factor.isFetching}
          onRetry={() => void factor.refetch()}
        />
      )}
      <div className={styles.sheetActions}>
        <Button type="button" tone="quiet" onClick={() => dialog.ref.current?.close()}>
          Đóng
        </Button>
        {gate === 'ready' && (
          <>
            <FinanceCommand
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
              onOpenDialog={() => setFactorExpired(false)}
              onFactorExpired={() => setFactorExpired(true)}
            />
            <FinanceCommand
              endpoint={`/api/admin/payments/${receipt.id}/verify`}
              label="Xác nhận đã nhận tiền"
              confirm="Chỉ xác nhận sau khi thấy tiền trong tài khoản. Tiền được ghi vào ký quỹ của đơn; nếu đơn không còn nhận khoản này thì chuyển sang hàng chờ hoàn cho khách."
              primary
              onOpenDialog={() => setFactorExpired(false)}
              onFactorExpired={() => setFactorExpired(true)}
            />
          </>
        )}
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
  {
    key: 'at',
    header: 'Yêu cầu lúc',
    nowrap: true,
    cell: (item) => <DateTimeCell value={item.createdAt} />,
  },
  {
    key: 'amount',
    header: 'Số tiền',
    numeric: true,
    cell: (item) => <span className={styles.moneyCell}>{vnd(item.amountVnd)}</span>,
  },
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

function PayoutActions({
  item,
  gate,
  factorFetching,
  onRequireFactor,
  onFactorExpired,
  onRetryFactor,
}: {
  item: QueuedPayout;
  gate: FactorGateState;
  factorFetching: boolean;
  onRequireFactor: (payout: QueuedPayout) => void;
  onFactorExpired: (payout: QueuedPayout) => void;
  onRetryFactor: () => void;
}) {
  if (!waiting(item)) return null;
  if (gate === 'loading') {
    return (
      <span className={styles.conditionNote} role="status">
        Đang kiểm tra trạng thái 2FA…
      </span>
    );
  }
  if (gate === 'error') {
    return (
      <div className={styles.factorRetry}>
        <span className={styles.conditionWarn} role="status">
          Không kiểm tra được trạng thái 2FA.
        </span>
        <Button type="button" tone="secondary" busy={factorFetching} onClick={onRetryFactor}>
          Kiểm tra lại 2FA
        </Button>
      </div>
    );
  }
  if (gate === 'setup' || gate === 'verify') {
    const copy = payoutFactorCopy(item.status, gate);
    return (
      <div className={styles.rowButtons}>
        <Button type="button" tone="secondary" onClick={() => onRequireFactor(item)}>
          {copy.button}
        </Button>
      </div>
    );
  }
  const endpoint = `/api/admin/payouts/${item.id}/transition`;
  const handleExpired = () => onFactorExpired(item);
  return (
    <div className={styles.rowButtons}>
      {item.status === 'requested' ? (
        <FinanceCommand
          endpoint={endpoint}
          body={{ status: 'approved' }}
          label="Duyệt rút tiền"
          confirm={`Duyệt ${vnd(item.amountVnd)} cho ${item.farmName} để chuyển khoản theo tài khoản đã lưu.`}
          primary
          onFactorExpired={handleExpired}
        />
      ) : (
        <FinanceCommand
          endpoint={endpoint}
          body={{ status: 'paid' }}
          label="Ghi nhận đã chuyển tiền"
          confirm={`Chỉ ghi nhận sau khi ngân hàng đã chuyển ${vnd(item.amountVnd)} cho ${item.farmName}.`}
          extra={(errors) => (
            <Control name="bankRefCode" label="Mã giao dịch ngân hàng" errors={errors} required />
          )}
          collect={(values) => ({ bankRefCode: String(values.get('bankRefCode')).trim() })}
          primary
          onFactorExpired={handleExpired}
        />
      )}
      <FinanceCommand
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
        onFactorExpired={handleExpired}
      />
    </div>
  );
}

function Payouts({ payouts }: { payouts: QueuedPayout[] }) {
  const factor = useFactorStatus();
  const gate = resolveFactorGate(factor.data, factor.isError);
  const pendingRows = useMemo(() => payouts.filter(waiting), [payouts]);
  const historyRows = useMemo(() => payouts.filter((item) => !waiting(item)), [payouts]);
  const [scope, setScope] = useState<'pending' | 'history' | 'all'>(() =>
    pendingRows.length > 0 ? 'pending' : 'all',
  );
  const [factorPrompt, setFactorPrompt] = useState<{
    payout: QueuedPayout;
    expired: boolean;
  } | null>(null);

  const visibleRows =
    scope === 'pending' ? pendingRows : scope === 'history' ? historyRows : payouts;
  const promptCopy = factorPrompt
    ? payoutFactorCopy(factorPrompt.payout.status, gate === 'setup' ? 'setup' : 'verify')
    : null;

  return (
    <>
      {payouts.length > 0 && (
        <div className={styles.subToolbar}>
          <Segmented
            label="Lọc yêu cầu rút tiền"
            value={scope}
            options={[
              { value: 'pending', label: `Chờ xử lý (${pendingRows.length})` },
              { value: 'history', label: `Lịch sử (${historyRows.length})` },
              { value: 'all', label: `Tất cả (${payouts.length})` },
            ]}
            onChange={(value) => setScope(value as 'pending' | 'history' | 'all')}
          />
        </div>
      )}
      <DataTable
        label="Yêu cầu rút tiền"
        pageSize={15}
        columns={payoutColumns}
        rows={visibleRows}
        rowKey={(item) => item.id}
        rowTone={(item) => (waiting(item) ? 'turn' : undefined)}
        actionsBelow
        rowActions={(item) => (
          <PayoutActions
            item={item}
            gate={gate}
            factorFetching={factor.isFetching}
            onRequireFactor={(payout) => setFactorPrompt({ payout, expired: false })}
            onFactorExpired={(payout) => setFactorPrompt({ payout, expired: true })}
            onRetryFactor={() => void factor.refetch()}
          />
        )}
        emptyIcon="checkCircle"
        emptyTitle={
          scope === 'pending'
            ? 'Không có yêu cầu rút tiền chờ xử lý'
            : scope === 'history'
              ? 'Chưa có lịch sử rút tiền'
              : 'Chưa có yêu cầu rút tiền'
        }
        emptyText={
          scope === 'pending'
            ? 'Mọi yêu cầu rút tiền đã được xử lý. Chọn tab Lịch sử để tra cứu các khoản đã chi hoặc đã từ chối.'
            : 'Khi nhà vườn gửi yêu cầu rút số dư khả dụng, danh sách sẽ hiển thị tại đây.'
        }
      />
      <PanelPresence>
        {factorPrompt && promptCopy && (
          <FactorStepUpDialog
            key={factorPrompt.payout.id}
            title={`Xác thực hai bước cho yêu cầu rút ${vnd(factorPrompt.payout.amountVnd)}`}
            actionText={`${promptCopy.action} cho ${factorPrompt.payout.farmName}`}
            expired={factorPrompt.expired}
            onClose={() => setFactorPrompt(null)}
          />
        )}
      </PanelPresence>
    </>
  );
}

function buildInvoiceColumns(showPeriod: boolean): Column<AdminInvoice>[] {
  return [
    {
      key: 'number',
      header: 'Số chứng từ',
      title: true,
      nowrap: true,
      cell: (item) => <span className={styles.code}>{item.invoiceNumber}</span>,
    },
    {
      key: 'order',
      header: 'Đơn hàng',
      cell: (item) =>
        item.orderId ? (
          <Link className={styles.orderLink} to={`/quan-tri/don-hang/${item.orderId}`}>
            {item.orderCode || 'Xem đơn'}
          </Link>
        ) : (
          '—'
        ),
    },
    ...(showPeriod
      ? [
          {
            key: 'period',
            header: 'Kỳ / ngày',
            nowrap: true,
            cell: (item: AdminInvoice) =>
              item.createdAt ? (
                <DateTimeCell value={item.createdAt} />
              ) : (
                (invoicePeriodHint(item.invoiceNumber) ?? '—')
              ),
          },
        ]
      : []),
    {
      key: 'amount',
      header: 'Số tiền',
      numeric: true,
      cell: (item) => <span className={styles.moneyCell}>{vnd(item.amountVnd)}</span>,
    },
  ];
}

function Invoices({ invoices: adminInvoices }: { invoices: AdminInvoice[] }) {
  const [query, setQuery] = useState('');
  const showPeriod = useMemo(
    () =>
      adminInvoices.some((item) =>
        Boolean(item.createdAt || invoicePeriodHint(item.invoiceNumber)),
      ),
    [adminInvoices],
  );
  const columns = useMemo(() => buildInvoiceColumns(showPeriod), [showPeriod]);
  const filtered = useMemo(() => filterAdminInvoices(adminInvoices, query), [adminInvoices, query]);
  return (
    <div className={styles.invoices}>
      {adminInvoices.length > 0 && (
        <div className={styles.invoiceSearchBar}>
          <label className={styles.invoiceSearchLabel}>
            <span className={styles.srOnly}>Tìm hóa đơn GTGT</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm số chứng từ, mã đơn hoặc số tiền…"
              maxLength={80}
            />
          </label>
          {query && (
            <Button type="button" tone="quiet" onClick={() => setQuery('')}>
              Xóa tìm kiếm
            </Button>
          )}
          <span className={styles.invoiceCount}>
            {filtered.length}/{adminInvoices.length} hóa đơn
          </span>
        </div>
      )}
      <DataTable
        label="Yêu cầu hóa đơn GTGT"
        pageSize={20}
        columns={columns}
        rows={filtered}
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
        emptyTitle={query ? 'Không tìm thấy hóa đơn khớp từ khóa' : 'Chưa có yêu cầu hóa đơn GTGT'}
        emptyText={
          query
            ? 'Thử nhập lại số chứng từ, mã đơn hoặc số tiền cần đối chiếu.'
            : 'Yêu cầu xuất hóa đơn GTGT từ đơn hàng hoàn tất sẽ hiển thị tại đây.'
        }
      />
    </div>
  );
}

const transactionColumns: Column<Transaction>[] = [
  {
    key: 'ref',
    header: 'Mã tham chiếu',
    title: true,
    cell: (item) => <PaymentRefCell code={item.paymentRef} />,
  },
  { key: 'type', header: 'Khoản', cell: (item) => milestones[item.type] },
  { key: 'provider', header: 'Phương thức', cell: (item) => providers[item.provider] },
  {
    key: 'at',
    header: 'Thời điểm',
    nowrap: true,
    cell: (item) => <DateTimeCell value={item.createdAt} />,
  },
  {
    key: 'amount',
    header: 'Số tiền',
    numeric: true,
    cell: (item) => <span className={styles.moneyCell}>{vnd(item.amountVnd)}</span>,
  },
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
      <QueryContent
        query={query}
        skeleton={<SkeletonTable columns={6} rows={6} label="Đang tải sổ giao dịch…" showLabel />}
      >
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
