import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Email } from '../../components/email';
import { Notice, StatusPill } from '../../components/ui';
import { Button } from '../../components/ui';
import { dateTime } from '../../lib/format';
import { notify } from '../../lib/notify';
import { ListPager, useWorkspaceQuery } from '../workspace/data';
import { DataTable, type Column } from '../workspace/data-table';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent } from '../workspace/layout';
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
import styles from './finance.module.css';

const PAGE_SIZE = 20;
const statusPill = (paid: boolean) => (
  <StatusPill status={paid ? 'completed' : 'pending'} label={paid ? 'Đã hoàn' : 'Chờ hoàn'} />
);
const accountLine = (account: { bankCode: string; accountNumber: string; accountHolder: string }) =>
  `${account.bankCode} ${account.accountNumber}, ${account.accountHolder}`;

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
        ) : (
          <Link to="/don-mua">{item.code}</Link>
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

const adminColumns: Column<AdminRefund>[] = [
  {
    key: 'customer',
    header: 'Khách',
    title: true,
    cell: (item) => (
      <>
        {item.customer.name}
        <span className={styles.sub}>{item.customer.phone}</span>
        <span className={styles.sub}>
          <Email address={item.customer.email} />
        </span>
      </>
    ),
  },
  {
    key: 'code',
    header: 'Đơn hoặc vé',
    cell: (item) => (
      <div>
        <span className={styles.code}>{item.code}</span>
        <span className={styles.sub}>
          {refundChannels[item.channel]}, khách trả qua{' '}
          {item.originProviders.map((provider) => providers[provider] ?? 'thu hộ').join(', ')}
        </span>
      </div>
    ),
  },
  {
    key: 'account',
    header: 'Tài khoản nhận hoàn',
    cell: (item) => {
      if (item.payout)
        return item.payout.accountNumber
          ? accountLine({
              bankCode: item.payout.bankCode!,
              accountNumber: item.payout.accountNumber,
              accountHolder: item.payout.accountHolder!,
            })
          : 'Hoàn qua cổng';
      return item.account ? accountLine(item.account) : 'Khách chưa khai';
    },
  },
  { key: 'at', header: 'Phát sinh', nowrap: true, cell: (item) => dateTime(item.createdAt) },
  { key: 'amount', header: 'Số tiền', numeric: true, cell: (item) => vnd(item.amountVnd) },
];

/** Hàng chờ chỉ gồm khoản chưa hoàn nên cột trạng thái chỉ có ở danh sách đã hoàn. */
const paidColumns: Column<AdminRefund>[] = [
  ...adminColumns,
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

function RefundActions({ item }: { item: AdminRefund }) {
  if (item.payout) return null;
  const methods = [
    ...(item.account ? (['bank_transfer'] as const) : []),
    ...(item.originProviders.some((provider) => provider === 'vnpay' || provider === 'momo')
      ? (['gateway'] as const)
      : []),
  ];
  const endpoint = `/api/admin/refunds/${item.id}`;
  return (
    <>
      {methods.length > 0 && (
        <Command
          endpoint={`${endpoint}/complete`}
          label="Ghi nhận đã hoàn"
          confirm={`Chỉ ghi sau khi ${vnd(item.amountVnd)} đã về ${item.customer.name}. Khách được báo ngay và bản ghi không sửa hay xóa được.`}
          body={{ accountNumber: item.account?.accountNumber }}
          extra={(errors) => (
            <>
              <Control as="select" name="method" label="Cách hoàn" errors={errors} required>
                {methods.map((method) => (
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
          dialogFields
        />
      )}
      {!item.account && (
        <Command endpoint={`${endpoint}/request-account`} label="Nhắc khách khai tài khoản" />
      )}
    </>
  );
}

/** Hàng chờ hoàn và lịch sử đã hoàn; bộ lọc và trang nằm trên URL cạnh `muc=hoan-tien`. */
export function AdminRefunds() {
  const [params, setParams] = useSearchParams();
  const paid = params.get('trang-thai') === 'da-hoan';
  const page = Math.max(1, Number(params.get('trang')) || 1);
  const query = useWorkspaceQuery<{ total: number; items: AdminRefund[] }>(
    `/api/admin/refunds?status=${paid ? 'paid' : 'pending'}&page=${page}`,
  );
  const show = (nextPaid: boolean, nextPage = 1) => {
    const next = new URLSearchParams({ muc: 'hoan-tien' });
    if (nextPaid) next.set('trang-thai', 'da-hoan');
    if (nextPage > 1) next.set('trang', String(nextPage));
    setParams(next, { replace: true });
  };
  return (
    <section className={workspace.panel} aria-label="Hoàn tiền">
      <div className={styles.rowButtons} role="group" aria-label="Lọc theo trạng thái hoàn">
        <Button
          type="button"
          tone={paid ? 'quiet' : 'secondary'}
          aria-pressed={!paid}
          onClick={() => show(false)}
        >
          Chờ hoàn
        </Button>
        <Button
          type="button"
          tone={paid ? 'secondary' : 'quiet'}
          aria-pressed={paid}
          onClick={() => show(true)}
        >
          Đã hoàn
        </Button>
      </div>
      <QueryContent query={query}>
        {(data) => (
          <>
            <DataTable
              label={paid ? 'Khoản đã hoàn' : 'Khoản chờ hoàn'}
              columns={paid ? paidColumns : adminColumns}
              rows={data.items}
              rowKey={(item) => item.id}
              actionsBelow
              rowActions={paid ? undefined : (item) => <RefundActions item={item} />}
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
    </section>
  );
}
