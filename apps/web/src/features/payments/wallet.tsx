import { useEffect, useMemo, useRef, type MouseEvent, type RefObject } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { FactList } from '../../components/fact-list';
import { Icon } from '../../components/icons';
import { ActionLink, Button, Notice, StatusPill } from '../../components/ui';
import { dateTime } from '../../lib/format';
import { notify } from '../../lib/notify';
import { Protected } from '../auth/pages';
import { Tabs } from '../../components/tabs';
import { TwoFactor, useFactorStatus } from '../auth/two-factor';
import { useWorkspaceQuery } from '../workspace/data';
import { DataTable, type Column } from '../workspace/data-table';
import { Feedback, MoneyControl, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import {
  ledgerEntries,
  requestPayout,
  payoutStates,
  payoutTone,
  type Payout,
  type WalletData,
} from './api';
import { vnd } from './commercial';
import { sourceKey, sourceKindLabel, sourceLinkLabel, sourcePath } from './wallet-links';
import styles from './wallet.module.css';

const PAYOUT_MINIMUM_VND = 100_000;

const movementLabels: Record<WalletData['movements'][number]['kind'], string> = {
  release: 'Tiền hàng vào ví',
  cod_cash: 'Trừ tiền mặt vườn đã thu (COD)',
  withdraw: 'Yêu cầu rút tiền',
  withdraw_rejected: 'Hoàn lại do từ chối rút',
};

type WalletTab = 'movements' | 'payouts' | 'ledger';
const TAB_PARAM_MAP: Record<string, WalletTab> = {
  'bien-dong': 'movements',
  'rut-tien': 'payouts',
  'ky-quy': 'ledger',
};
const TAB_TO_PARAM: Record<WalletTab, string> = {
  movements: 'bien-dong',
  payouts: 'rut-tien',
  ledger: 'ky-quy',
};

type Movement = WalletData['movements'][number];
/**
 * FARM-07: Gộp mã đơn phụ ngay dưới tên khoản để bảng giữ 4 cột gọn (không bị mã BL dài
 * đẩy thành chồng thẻ trên 1.440 px), canh phải hai cột tiền.
 */
const movementColumns: Column<Movement>[] = [
  {
    key: 'kind',
    header: 'Khoản & mã đơn',
    title: true,
    cell: (row) => {
      const path = sourcePath(row, row.code);
      const channel = sourceKindLabel(row);
      const linkText = sourceLinkLabel(row, row.code);
      return (
        <span className={styles.entryCell}>
          <span className={styles.entryTitle}>{movementLabels[row.kind]}</span>
          {row.kind === 'cod_cash' && (
            <span className={styles.entrySub}>
              Vườn đã nhận tiền mặt. Ví trừ khoản này để tránh trả hai lần, cùng phí sàn và tiền
              hoàn nếu có.
            </span>
          )}
          {(channel || linkText) && (
            <span className={styles.entrySub}>
              {channel && row.code && <span>{channel}</span>}
              {path && linkText ? (
                <Link className={styles.sourceInline} to={path}>
                  <span>{linkText}</span>
                  <Icon name="arrowRight" />
                </Link>
              ) : (
                channel && <span className={styles.codeMuted}>{channel}</span>
              )}
            </span>
          )}
        </span>
      );
    },
  },
  { key: 'at', header: 'Thời điểm', nowrap: true, cell: (row) => dateTime(row.createdAt) },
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

type LedgerRow = WalletData['ledger'][number] & { code?: string | null };

function buildLedgerColumns(codeBySource: Map<string, string>): Column<LedgerRow>[] {
  return [
    {
      key: 'type',
      header: 'Khoản & nguồn đối chiếu',
      title: true,
      cell: (row) => {
        const key = sourceKey(row);
        const code = row.code ?? (key ? codeBySource.get(key) : null) ?? null;
        const channel = sourceKindLabel(row);
        const linkText = sourceLinkLabel(row, code);
        const path = sourcePath(row, code);
        const entryName =
          ledgerEntries[
            row.entryType === 'adjustment' && row.retailOrderId ? 'cod_cash' : row.entryType
          ] ?? row.entryType;
        return (
          <span className={styles.entryCell}>
            <span className={styles.entryTitle}>{entryName}</span>
            {(channel || linkText) && (
              <span className={styles.entrySub}>
                {channel && code && <span>{channel}</span>}
                {path && linkText ? (
                  <Link className={styles.sourceInline} to={path}>
                    <span>{linkText}</span>
                    <Icon name="arrowRight" />
                  </Link>
                ) : (
                  channel && <span className={styles.codeMuted}>{channel}</span>
                )}
              </span>
            )}
          </span>
        );
      },
    },
    { key: 'at', header: 'Thời điểm', nowrap: true, cell: (row) => dateTime(row.createdAt) },
    { key: 'amount', header: 'Số tiền', numeric: true, cell: (row) => vnd(row.amountVnd) },
  ];
}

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

/** Bảng dài trong ví: 10 dòng một lần, "Xem thêm" giữ số dòng trên URL để quay lại đúng vị trí (FARM-12). */
function WalletTable<Row>({
  title,
  rows,
  limit,
  onMore,
  ...table
}: {
  title: string;
  rows: Row[];
  limit: number;
  onMore: () => void;
  columns: Column<Row>[];
  rowKey: (row: Row) => string;
  rowHref?: (row: Row) => string | undefined;
  emptyTitle?: string;
  emptyText?: string;
}) {
  return (
    <section className={workspace.panel}>
      <h2 className={styles.tabHeading}>{title}</h2>
      <DataTable label={title} rows={rows.slice(0, limit)} {...table} />
      {rows.length > limit && (
        <p className={styles.more}>
          <span>
            {limit} / {rows.length} dòng
          </span>
          <Button type="button" tone="secondary" onClick={onMore}>
            Xem thêm
          </Button>
        </p>
      )}
    </section>
  );
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function focusWithdrawTarget(section: HTMLElement) {
  const target =
    section.querySelector<HTMLElement>(
      'input[name="code"]:not(:disabled), input[data-field="amountVnd"]:not(:disabled), a[href^="/quan-ly/ho-so"]',
    ) ?? section.querySelector<HTMLElement>('#withdraw');
  target?.focus({ preventScroll: true });
}

function Wallet() {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const balanceRef = useRef<HTMLElement>(null);
  const ledgerRef = useRef<HTMLDivElement>(null);
  const withdrawRef = useRef<HTMLElement>(null);
  const rawTab = params.get('muc') ?? '';
  const requestedTab: WalletTab = TAB_PARAM_MAP[rawTab] ?? 'movements';
  const parsedLimit = Number(params.get('hien'));
  const limit = Number.isFinite(parsedLimit) && parsedLimit >= 10 ? parsedLimit : 10;

  const setTab = (nextTab: WalletTab) => {
    const next = new URLSearchParams(params);
    next.set('muc', TAB_TO_PARAM[nextTab]);
    next.delete('hien');
    setParams(next, { replace: true });
  };

  const showMore = () => {
    const next = new URLSearchParams(params);
    next.set('hien', String(limit + 10));
    setParams(next, { replace: true });
  };

  const jumpToWithdraw = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    const section = withdrawRef.current;
    if (!section) return;
    section.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
    focusWithdrawTarget(section);
  };

  const returnToLedger = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    const top = balanceRef.current ?? ledgerRef.current;
    top?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
    const activeTab = ledgerRef.current?.querySelector<HTMLElement>(
      '[role="tab"][aria-selected="true"]',
    );
    (activeTab ?? ledgerRef.current)?.focus({ preventScroll: true });
  };

  const query = useWorkspaceQuery<WalletData>('/api/my/wallet');
  const hasWalletData = Boolean(query.data);

  useEffect(() => {
    if (location.hash !== '#rut-tien' || !hasWalletData || !withdrawRef.current) return;
    withdrawRef.current.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
    focusWithdrawTarget(withdrawRef.current);
  }, [location.hash, hasWalletData]);

  const codeBySource = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of query.data?.movements ?? []) {
      const key = sourceKey(m);
      if (key && m.code && !map.has(key)) map.set(key, m.code);
    }
    return map;
  }, [query.data?.movements]);
  const ledgerColumns = useMemo(() => buildLedgerColumns(codeBySource), [codeBySource]);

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
        {(data) => {
          const tab: WalletTab =
            requestedTab === 'payouts' && !data.payouts.length ? 'movements' : requestedTab;
          return (
            <div className={styles.frame}>
              <div className={styles.grid}>
                <section
                  ref={balanceRef}
                  className={`${workspace.panel} ${styles.balance}`}
                  aria-labelledby="balance"
                >
                  <div className={styles.balanceHead}>
                    <h2 id="balance">Có thể rút</h2>
                    <a href="#rut-tien" className={styles.jumpWithdraw} onClick={jumpToWithdraw}>
                      <span>Rút tiền</span>
                      <Icon name="scrollDown" />
                    </a>
                  </div>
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

                <div id="so-vi" ref={ledgerRef} className={styles.ledger}>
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
                        limit={limit}
                        onMore={showMore}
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
                        limit={limit}
                        onMore={showMore}
                        rowKey={(row) => row.id}
                      />
                    )}
                    {tab === 'ledger' && (
                      <WalletTable
                        title="Lịch sử ký quỹ và phí"
                        columns={ledgerColumns}
                        rows={data.ledger}
                        limit={limit}
                        onMore={showMore}
                        rowKey={(row) => row.id}
                        emptyTitle="Chưa có giao dịch"
                      />
                    )}
                  </Tabs>
                </div>

                <Withdrawal
                  data={data}
                  sectionRef={withdrawRef}
                  onReturnToLedger={returnToLedger}
                />
              </div>
            </div>
          );
        }}
      </QueryContent>
    </Workspace>
  );
}

function Withdrawal({
  data,
  sectionRef,
  onReturnToLedger,
}: {
  data: WalletData;
  sectionRef: RefObject<HTMLElement | null>;
  onReturnToLedger: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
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
    <section
      id="rut-tien"
      ref={sectionRef}
      className={`${workspace.panel} ${styles.withdraw}`}
      aria-labelledby="withdraw"
    >
      <div className={styles.withdrawHead}>
        <h2 id="withdraw" tabIndex={-1}>
          Rút tiền
        </h2>
        <a href="#so-vi" className={styles.jumpBack} onClick={onReturnToLedger}>
          <Icon name="arrowLeft" />
          <span>Về sổ ví</span>
        </a>
      </div>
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
