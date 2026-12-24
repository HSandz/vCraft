import { useState } from 'react';
import { Link } from 'react-router';
import { FactList } from '../../components/fact-list';
import { ActionLink, Button, Notice, StatusPill } from '../../components/ui';
import { dateTime } from '../../lib/format';
import { notify } from '../../lib/notify';
import { Protected } from '../auth/pages';
import { Tabs } from '../../components/tabs';
import { TwoFactor, useFactorStatus } from '../auth/two-factor';
import { useWorkspaceQuery } from '../workspace/data';
import { DataTable, type Column } from '../workspace/data-table';
import { DetailLayout } from '../workspace/detail-layout';
import { Feedback, MoneyControl, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import {
  ledgerEntries,
  requestPayout,
  payoutStates,
  payoutTone,
  type MoneySource,
  type Payout,
  type WalletData,
} from './api';
import { vnd } from './commercial';
import styles from './wallet.module.css';

const PAYOUT_MINIMUM_VND = 100_000;

const movementLabels: Record<WalletData['movements'][number]['kind'], string> = {
  release: 'Tiền hàng vào ví',
  cod_cash: 'Trừ tiền mặt vườn đã thu (COD)',
  withdraw: 'Yêu cầu rút tiền',
  withdraw_rejected: 'Hoàn lại do từ chối rút',
};

function sourcePath(row: MoneySource) {
  if (row.retailOrderId) return `/quan-ly/don-ban-le/${row.retailOrderId}`;
  if (row.tourBookingId) return '/quan-ly/tham-quan';
  return row.orderId ? `/quan-ly/phan-viec/${row.orderId}` : undefined;
}

type Movement = WalletData['movements'][number];
const movementColumns: Column<Movement>[] = [
  { key: 'kind', header: 'Loại', title: true, cell: (row) => movementLabels[row.kind] },
  { key: 'at', header: 'Thời điểm', nowrap: true, cell: (row) => dateTime(row.createdAt) },
  {
    key: 'source',
    header: 'Đơn',
    nowrap: true,
    cell: (row) => {
      const path = sourcePath(row);
      return path && row.code ? (
        <Link className={styles.source} to={path}>
          {row.code}
        </Link>
      ) : (
        '—'
      );
    },
  },
  {
    key: 'amount',
    header: 'Số tiền',
    numeric: true,
    cell: (row) =>
      row.amountVnd.startsWith('-') ? (
        <span className={styles.out}>−{vnd(row.amountVnd.slice(1))}</span>
      ) : (
        <span className={styles.in}>+{vnd(row.amountVnd)}</span>
      ),
  },
  { key: 'balance', header: 'Số dư sau', numeric: true, cell: (row) => vnd(row.balanceVnd) },
];

const payoutColumns: Column<Payout>[] = [
  { key: 'amount', header: 'Số tiền', title: true, cell: (row) => vnd(row.amountVnd) },
  { key: 'at', header: 'Yêu cầu lúc', cell: (row) => dateTime(row.createdAt) },
  {
    key: 'status',
    header: 'Trạng thái',
    bare: true,
    cell: (row) => <StatusPill status={payoutTone[row.status]!} label={payoutStates[row.status]} />,
  },
  {
    key: 'note',
    header: 'Ghi chú',
    cell: (row) =>
      row.bankRefCode ? (
        <Button
          type="button"
          tone="quiet"
          onClick={() => {
            void navigator.clipboard
              .writeText(row.bankRefCode!)
              .then(() => notify.copied('mã giao dịch'));
          }}
        >
          Chép mã {row.bankRefCode}
        </Button>
      ) : row.rejectReason ? (
        `Lý do: ${row.rejectReason}`
      ) : (
        '—'
      ),
  },
];

type LedgerRow = WalletData['ledger'][number];
const ledgerColumns: Column<LedgerRow>[] = [
  {
    key: 'type',
    header: 'Khoản',
    title: true,
    cell: (row) =>
      (ledgerEntries[
        row.entryType === 'adjustment' && row.retailOrderId ? 'cod_cash' : row.entryType
      ] ?? row.entryType) + (row.tourBookingId ? ' (Tham quan vườn)' : ''),
  },
  { key: 'at', header: 'Thời điểm', nowrap: true, cell: (row) => dateTime(row.createdAt) },
  { key: 'amount', header: 'Số tiền', numeric: true, cell: (row) => vnd(row.amountVnd) },
];

/** Số dư khả dụng âm là phí sàn và tiền hoàn của đơn COD còn nợ; trả về phần nợ (số dương) hoặc `undefined`. */
const owed = (data: WalletData) =>
  data.wallet.availableBalanceVnd.startsWith('-')
    ? data.wallet.availableBalanceVnd.slice(1)
    : undefined;

export function WalletPage() {
  return (
    <Protected farm={{ owner: true }}>
      <Wallet />
    </Protected>
  );
}

/** Bảng dài trong ví: 10 dòng một lần, "Xem thêm" để mở tiếp. */
function WalletTable<Row>({
  title,
  rows,
  ...table
}: {
  title: string;
  rows: Row[];
  columns: Column<Row>[];
  rowKey: (row: Row) => string;
  rowHref?: (row: Row) => string | undefined;
  emptyTitle?: string;
  emptyText?: string;
}) {
  const [limit, setLimit] = useState(10);
  return (
    <section className={workspace.panel}>
      <h2 className={styles.tabHeading}>{title}</h2>
      <DataTable label={title} rows={rows.slice(0, limit)} {...table} />
      {rows.length > limit && (
        <p className={styles.more}>
          <span>
            {limit} / {rows.length} dòng
          </span>
          <Button type="button" tone="secondary" onClick={() => setLimit(limit + 10)}>
            Xem thêm
          </Button>
        </p>
      )}
    </section>
  );
}

type WalletTab = 'movements' | 'payouts' | 'ledger';

function Wallet() {
  const [tab, setTab] = useState<WalletTab>('movements');
  const query = useWorkspaceQuery<WalletData>('/api/my/wallet');
  return (
    <Workspace
      title="Ví nhà vườn"
      actions={
        <ActionLink tone="secondary" to="/quan-ly/thong-ke">
          Xem thống kê doanh thu
        </ActionLink>
      }
    >
      <QueryContent query={query}>
        {(data) => (
          <DetailLayout
            asideFirst
            aside={
              <>
                <section
                  className={`${workspace.panel} ${styles.balance}`}
                  aria-labelledby="balance"
                >
                  <h2 id="balance">Có thể rút</h2>
                  <p className={styles.available}>
                    {vnd(owed(data) ? '0' : data.wallet.availableBalanceVnd)}
                  </p>
                  {owed(data) && (
                    <Notice tone="info" title={`Đang nợ vBloom ${vnd(owed(data)!)}`}>
                      Phí sàn và tiền hoàn của đơn thu hộ (COD), tự trừ vào khoản tiền về sau.
                    </Notice>
                  )}
                  <dl>
                    <div>
                      <dt>Đang ký quỹ</dt>
                      <dd>{vnd(data.wallet.pendingEscrowVnd)}</dd>
                    </div>
                    <div>
                      <dt>Đã rút</dt>
                      <dd>{vnd(data.wallet.totalWithdrawnVnd)}</dd>
                    </div>
                  </dl>
                </section>
                <Withdrawal data={data} />
              </>
            }
          >
            <Tabs
              label="Sổ ví"
              selected={tab}
              onSelect={setTab}
              tabs={[
                { id: 'movements', label: 'Biến động số dư' },
                ...(data.payouts.length
                  ? [{ id: 'payouts' as const, label: 'Yêu cầu rút tiền' }]
                  : []),
                { id: 'ledger', label: 'Ký quỹ và phí' },
              ]}
            >
              {tab === 'movements' && (
                <WalletTable
                  title="Biến động số dư khả dụng"
                  columns={movementColumns}
                  rows={data.movements}
                  rowKey={(row) => row.id}
                  emptyTitle="Chưa có tiền vào ví"
                  emptyText="Tiền hàng chuyển vào đây sau khi khách kiểm nhận hoặc hết hạn kiểm nhận."
                />
              )}
              {tab === 'payouts' && (
                <WalletTable
                  title="Yêu cầu rút tiền đã gửi"
                  columns={payoutColumns}
                  rows={data.payouts}
                  rowKey={(row) => row.id}
                />
              )}
              {tab === 'ledger' && (
                <WalletTable
                  title="Lịch sử ký quỹ và phí"
                  columns={ledgerColumns}
                  rows={data.ledger}
                  rowKey={(row) => row.id}
                  rowHref={sourcePath}
                  emptyTitle="Chưa có giao dịch"
                />
              )}
            </Tabs>
          </DetailLayout>
        )}
      </QueryContent>
    </Workspace>
  );
}

function Withdrawal({ data }: { data: WalletData }) {
  const factor = useFactorStatus();
  const create = useWrite(
    (amountVnd: string) => requestPayout(amountVnd),
    () => notify.success('Đã gửi yêu cầu rút tiền'),
  );
  // Số dư là chuỗi số nguyên; chỉ đổi sang number để giới hạn ô nhập, backend vẫn kiểm tra bằng BigInt.
  const available = Number(data.wallet.availableBalanceVnd);
  const blocked = owed(data)
    ? 'Trừ hết khoản đang nợ rồi mới rút được.'
    : !data.bank
      ? 'Chưa có tài khoản ngân hàng được Ban quản lý duyệt.'
      : available < PAYOUT_MINIMUM_VND
        ? 'Số dư khả dụng chưa đạt mức rút tối thiểu.'
        : undefined;
  return (
    <section className={workspace.panel} aria-labelledby="withdraw">
      <h2 id="withdraw">Rút tiền</h2>
      {data.bank ? (
        <div className={styles.bank}>
          <div className={styles.bankHead}>
            <h3>Tài khoản nhận tiền</h3>
            <StatusPill status="active" label="Đã duyệt" />
          </div>
          <FactList
            layout="rows"
            items={[
              { label: 'Ngân hàng', value: data.bank.code },
              { label: 'Tài khoản', value: `••••${data.bank.accountLast4}` },
              { label: 'Chủ tài khoản', value: data.bank.holder },
            ]}
          />
        </div>
      ) : (
        <div>
          <ActionLink tone="secondary" to="/quan-ly/ho-so?muc=ngan-hang">
            Bổ sung tài khoản ngân hàng trong hồ sơ nhà vườn
          </ActionLink>
        </div>
      )}
      {factor.data?.enabled && !factor.data.verified && <TwoFactor inline />}
      <form
        // Gửi xong thì xóa số tiền vừa nhập.
        key={data.payouts.length}
        onSubmit={(event) =>
          create.submit(event, String(new FormData(event.currentTarget).get('amountVnd')))
        }
      >
        <MoneyControl
          name="amountVnd"
          label="Số tiền muốn rút (đồng)"
          hint={blocked ?? 'Tối thiểu 100.000 đ mỗi lần.'}
          errors={create.fields}
          max={blocked ? undefined : available}
          disabled={Boolean(blocked)}
          required
        />
        <Button busy={create.isPending} disabled={Boolean(blocked)}>
          Gửi yêu cầu rút tiền
        </Button>
      </form>
      <Feedback error={create.error} />
    </section>
  );
}
