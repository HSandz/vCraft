import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useChoiceHighlight } from '../../lib/use-choice-highlight';
import { PanelPresence } from '../../components/panel-presence';
import { Email } from '../../components/email';
import { Button, Notice, SkeletonTable, StatusPill } from '../../components/ui';
import { dateTime } from '../../lib/format';
import { notify } from '../../lib/notify';
import { useFactorStatus } from '../auth/two-factor';
import { ListPager, useWorkspaceQuery } from '../workspace/data';
import { DataTable, type Column } from '../workspace/data-table';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent } from '../workspace/layout';
import { formatWaitTime } from '../workspace/wait-time';
import workspace from '../workspace/workspace.module.css';
import {
  providers,
  refundChannels,
  refundMethods,
  saveRefundAccount,
  type AdminRefund,
  type MyRefund,
  type MyRefunds,
  type RefundAccount,
} from './api';
import { vnd } from './commercial';
import { DateTimeCell, FactorStepUpDialog, FinanceCommand, PaymentRefCell } from './factor-gate';
import {
  evaluateRefund,
  refundConfirmMessage,
  resolveFactorGate,
  type FactorGateState,
  type RefundMethodOption,
} from './finance-rules';
import styles from './finance.module.css';

const PAGE_SIZE = 20;
const statusPill = (paid: boolean) => (
  <StatusPill status={paid ? 'completed' : 'pending'} label={paid ? 'Đã hoàn' : 'Chờ hoàn'} />
);

export const useMyRefunds = (enabled: boolean, page = 1) =>
  useWorkspaceQuery<MyRefunds>(`/api/my/refunds?page=${page}`, enabled);

/* ------------------------------------------------------------------ Khách */

const myColumns: Column<MyRefund>[] = [
  {
    key: 'code',
    header: 'Đơn hoặc vé',
    title: true,
    cell: (item) => (
      <>
        {item.channel === 'wholesale' ? (
          <Link to={`/don-hang/${item.orderId}`}>{item.code}</Link>
        ) : item.channel === 'tour' ? (
          <Link to={`/ve-tham-quan/${item.code}`}>{item.code}</Link>
        ) : item.retailOrderId ? (
          <Link to={`/don-mua/${item.retailOrderId}`}>{item.code}</Link>
        ) : (
          item.code
        )}
        <span className={styles.sub}>{refundChannels[item.channel]}</span>
      </>
    ),
  },
  { key: 'amount', header: 'Số tiền', numeric: true, cell: (item) => vnd(item.amountVnd) },
  { key: 'at', header: 'Phát sinh', cell: (item) => dateTime(item.createdAt) },
  {
    key: 'status',
    header: 'Trạng thái',
    bare: true,
    cell: (item) => (
      <div className={styles.state}>
        {statusPill(item.status === 'paid')}
        {item.paidAt && (
          <span className={styles.sub}>
            {dateTime(item.paidAt)}, mã {item.bankReference}
          </span>
        )}
      </div>
    ),
  },
];

/** Tài khoản nhận hoàn và danh sách khoản hoàn của khách ở ba kênh mua. */
export function RefundsPanel({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const account = useWorkspaceQuery<{ account: RefundAccount | null }>('/api/my/refund-account');
  const [page, setPage] = useState(1);
  const refunds = useMyRefunds(true, page);
  return (
    <div className={styles.queues}>
      <section className={workspace.panel}>
        <h2>Tài khoản nhận hoàn tiền</h2>
        <p>Ban quản lý chuyển tiền hoàn của đơn hàng và vé tham quan vào tài khoản này.</p>
        <QueryContent query={account}>
          {(data) => <AccountForm account={data.account} onDirtyChange={onDirtyChange} />}
        </QueryContent>
      </section>
      <section className={workspace.panel}>
        <h2>Khoản hoàn của tôi</h2>
        <QueryContent query={refunds}>
          {(data) => (
            <>
              <DataTable
                label="Khoản hoàn của tôi"
                columns={myColumns}
                rows={data.items}
                rowKey={(item) => item.id}
                emptyIcon="checkCircle"
                emptyTitle="Chưa có khoản hoàn nào"
                emptyText="Khi đơn hoặc vé được hoàn tiền, bạn theo dõi trạng thái tại đây."
              />
              <ListPager page={page} size={PAGE_SIZE} total={data.total} onChange={setPage} />
            </>
          )}
        </QueryContent>
      </section>
    </div>
  );
}

function AccountForm({
  account,
  onDirtyChange,
}: {
  account: RefundAccount | null;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const write = useWrite(
    (form: FormData) => saveRefundAccount(Object.fromEntries(form)),
    () => {
      onDirtyChange(false);
      notify.success('Đã lưu tài khoản nhận hoàn tiền.');
    },
  );
  return (
    <form
      className={styles.accountForm}
      onChange={() => onDirtyChange(true)}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      <Control
        name="bankCode"
        label="Ngân hàng"
        hint="Ví dụ VCB, BIDV, Techcombank."
        defaultValue={account?.bankCode}
        errors={write.fields}
        maxLength={32}
        required
      />
      <Control
        name="accountNumber"
        label="Số tài khoản"
        defaultValue={account?.accountNumber}
        errors={write.fields}
        maxLength={40}
        required
      />
      <Control
        name="accountHolder"
        label="Tên chủ tài khoản"
        defaultValue={account?.accountHolder}
        errors={write.fields}
        maxLength={120}
        required
      />
      <div>
        <Button busy={write.isPending}>Lưu tài khoản nhận hoàn</Button>
      </div>
      <Feedback error={write.error} />
    </form>
  );
}

/** Lời nhắc cho khách còn tiền chờ hoàn mà chưa khai tài khoản. */
export function RefundReminder() {
  return (
    <Notice tone="info" title="Bạn có tiền chờ hoàn">
      <Link to="/tai-khoan?muc=hoan-tien">Khai tài khoản nhận hoàn</Link> để Ban quản lý chuyển tiền
      cho bạn.
    </Notice>
  );
}

/* --------------------------------------------------------------- Tài chính */

function buildAdminColumns(factor: FactorGateState, paid: boolean): Column<AdminRefund>[] {
  const base: Column<AdminRefund>[] = [
    {
      key: 'code',
      header: 'Đơn hoặc vé',
      title: true,
      cell: (item) => (
        <div>
          <PaymentRefCell code={item.code} what={item.channel === 'tour' ? 'mã vé' : 'mã đơn'} />
          {!paid && <span className={styles.refundWait}>{formatWaitTime(item.createdAt)}</span>}
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Số tiền',
      numeric: true,
      cell: (item) => <strong className={styles.refundAmount}>{vnd(item.amountVnd)}</strong>,
    },
    {
      key: 'customer',
      header: 'Khách',
      cell: (item) => (
        <div>
          {item.customer.name}
          <details className={styles.refundContact}>
            <summary>Liên hệ</summary>
            <span className={styles.sub}>{item.customer.phone}</span>
            <Email address={item.customer.email} />
          </details>
        </div>
      ),
    },
    {
      key: 'account',
      header: paid ? 'Kênh đã hoàn' : 'Kênh hoàn và điều kiện',
      cell: (item) => {
        const plan = evaluateRefund(item, factor);
        return (
          <div className={styles.state}>
            <span className={styles.sub}>
              {refundChannels[item.channel]}, khách trả qua{' '}
              {item.originProviders.map((provider) => providers[provider] ?? 'thu hộ').join(', ')}
            </span>
            <span>{plan.channelSummary}</span>
            {plan.conditionNote && !plan.needsFactor && (
              <span
                className={
                  plan.needsBankAccount || plan.needsFactorRetry
                    ? styles.conditionWarn
                    : styles.conditionNote
                }
              >
                {plan.conditionNote}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'at',
      header: 'Phát sinh',
      nowrap: true,
      cell: (item) => <DateTimeCell value={item.createdAt} />,
    },
  ];
  if (!paid) return base;
  return [
    ...base,
    {
      key: 'status',
      header: 'Trạng thái',
      bare: true,
      cell: (item) => (
        <div className={styles.state}>
          {statusPill(Boolean(item.payout))}
          {item.payout && (
            <span className={styles.sub}>
              {dateTime(item.payout.paidAt)}, mã {item.payout.bankReference}
            </span>
          )}
          {item.payout?.note && <span className={styles.sub}>{item.payout.note}</span>}
        </div>
      ),
    },
  ];
}

function RefundActions({
  item,
  factor,
  factorFetching,
  onRequireFactor,
  onFactorExpired,
  onRetryFactor,
}: {
  item: AdminRefund;
  factor: FactorGateState;
  factorFetching: boolean;
  onRequireFactor: (refund: AdminRefund) => void;
  onFactorExpired: (refund: AdminRefund) => void;
  onRetryFactor: () => void;
}) {
  const plan = evaluateRefund(item, factor);
  const [selectedMethod, setSelectedMethod] = useState<RefundMethodOption>(
    () => plan.methods[0] ?? 'bank_transfer',
  );
  if (item.payout) return null;
  const activeMethod: RefundMethodOption = plan.methods.includes(selectedMethod)
    ? selectedMethod
    : (plan.methods[0] ?? 'bank_transfer');
  const endpoint = `/api/admin/refunds/${item.id}`;
  return (
    <div className={styles.rowButtons}>
      {plan.canCompleteNow && (
        <FinanceCommand
          endpoint={`${endpoint}/complete`}
          label="Ghi nhận đã hoàn"
          confirm={refundConfirmMessage(item, activeMethod)}
          body={{ accountNumber: item.account?.accountNumber }}
          extra={(errors) => (
            <>
              <Control
                as="select"
                name="method"
                label="Cách hoàn"
                value={activeMethod}
                onChange={(event) => setSelectedMethod(event.target.value as RefundMethodOption)}
                errors={errors}
                required
              >
                {plan.methods.map((method) => (
                  <option key={method} value={method}>
                    {refundMethods[method]}
                  </option>
                ))}
              </Control>
              <Control name="bankReference" label="Mã giao dịch hoàn" errors={errors} required />
              <Control name="note" label="Ghi chú (không bắt buộc)" errors={errors} />
            </>
          )}
          collect={(values) => ({
            method: String(values.get('method')),
            bankReference: String(values.get('bankReference')).trim(),
            note: String(values.get('note') ?? '').trim(),
          })}
          primary
          onFactorExpired={() => onFactorExpired(item)}
        />
      )}
      {plan.needsFactor && (
        <Button type="button" tone="secondary" onClick={() => onRequireFactor(item)}>
          {factor === 'setup' ? 'Thiết lập 2FA để ghi hoàn' : 'Xác thực 2FA để ghi hoàn'}
        </Button>
      )}
      {plan.needsFactorRetry && (
        <Button type="button" tone="secondary" busy={factorFetching} onClick={onRetryFactor}>
          Kiểm tra lại 2FA
        </Button>
      )}
      {plan.needsBankAccount && (
        <Command endpoint={`${endpoint}/request-account`} label="Nhắc khách khai tài khoản" />
      )}
    </div>
  );
}

/** Hàng chờ hoàn và lịch sử đã hoàn; bộ lọc và trang nằm trên URL cạnh `muc=hoan-tien`. */
export function AdminRefunds() {
  const [params, setParams] = useSearchParams();
  const paid = params.get('trang-thai') === 'da-hoan';
  const page = Math.max(1, Number(params.get('trang')) || 1);
  const factorStatus = useFactorStatus();
  const factor = resolveFactorGate(factorStatus.data, factorStatus.isError);
  const [factorPrompt, setFactorPrompt] = useState<{
    refund: AdminRefund;
    expired: boolean;
  } | null>(null);
  const query = useWorkspaceQuery<{ total: number; items: AdminRefund[] }>(
    `/api/admin/refunds?status=${paid ? 'paid' : 'pending'}&page=${page}`,
  );
  const show = (nextPaid: boolean, nextPage = 1) => {
    const next = new URLSearchParams({ muc: 'hoan-tien' });
    if (nextPaid) next.set('trang-thai', 'da-hoan');
    if (nextPage > 1) next.set('trang', String(nextPage));
    setParams(next, { replace: true });
  };
  const statusOptions = useMemo(
    () => [
      { value: 'pending', label: 'Chờ hoàn' },
      { value: 'paid', label: 'Đã hoàn' },
    ],
    [],
  );
  const { trackRef, overlayRef, select } = useChoiceHighlight(
    statusOptions,
    paid ? 'paid' : 'pending',
    (next) => show(next === 'paid'),
  );
  return (
    <section className={workspace.panel} aria-label="Hoàn tiền">
      <div
        ref={trackRef}
        className={styles.refundSwitch}
        role="group"
        aria-label="Lọc theo trạng thái hoàn"
      >
        {statusOptions.map((opt) => {
          const active = (opt.value === 'paid') === paid;
          return (
            <button
              key={opt.value}
              type="button"
              data-choice=""
              className={styles.refundSwitchBtn}
              aria-pressed={active}
              onClick={() => select(opt.value)}
            >
              {opt.label}
            </button>
          );
        })}
        <div ref={overlayRef} className={styles.refundSwitchLayer} aria-hidden="true">
          {statusOptions.map((opt) => (
            <span key={opt.value} className={styles.refundSwitchActive} data-label={opt.label} />
          ))}
        </div>
      </div>
      <QueryContent
        query={query}
        skeleton={
          <SkeletonTable
            columns={paid ? 6 : 5}
            rows={5}
            label={
              paid ? 'Đang tải danh sách khoản đã hoàn…' : 'Đang tải danh sách khoản chờ hoàn…'
            }
            showLabel
          />
        }
      >
        {(data) => (
          <>
            <DataTable
              label={paid ? 'Khoản đã hoàn' : 'Khoản chờ hoàn'}
              columns={buildAdminColumns(factor, paid)}
              rows={data.items}
              rowKey={(item) => item.id}
              actionsBelow
              rowActions={
                paid
                  ? undefined
                  : (item) => (
                      <RefundActions
                        item={item}
                        factor={factor}
                        factorFetching={factorStatus.isFetching}
                        onRequireFactor={(refund) => setFactorPrompt({ refund, expired: false })}
                        onFactorExpired={(refund) => setFactorPrompt({ refund, expired: true })}
                        onRetryFactor={() => void factorStatus.refetch()}
                      />
                    )
              }
              emptyIcon="checkCircle"
              emptyTitle={paid ? 'Chưa ghi nhận khoản hoàn nào' : 'Không còn khoản chờ hoàn'}
              emptyText="Khoản hoàn của đơn sỉ, đơn lẻ và vé tham quan hiện tại đây."
            />
            <ListPager
              page={page}
              size={PAGE_SIZE}
              total={data.total}
              totalLabel="khoản"
              onChange={(value) => show(paid, value)}
            />
          </>
        )}
      </QueryContent>
      <PanelPresence>
        {factorPrompt && (
          <FactorStepUpDialog
            key={factorPrompt.refund.id}
            title={`Xác thực hai bước cho khoản hoàn ${vnd(factorPrompt.refund.amountVnd)}`}
            actionText={`ghi nhận hoàn tiền cho ${factorPrompt.refund.customer.name}`}
            expired={factorPrompt.expired}
            onClose={() => setFactorPrompt(null)}
          />
        )}
      </PanelPresence>
    </section>
  );
}
