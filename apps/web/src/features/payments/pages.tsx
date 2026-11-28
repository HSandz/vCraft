import controls from '../../components/ui.module.css';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button, Empty } from '../../components/ui';
import { dateTime } from '../../lib/format';
import type { Media } from '../../lib/types';
import { FINANCE_ROLES, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { TwoFactor, useFactorStatus } from '../auth/two-factor';
import { useWorkspaceQuery } from '../workspace/data';
import { Command, Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent, Workspace } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import {
  EvidenceField,
  EvidencePhotos,
  evidenceFiles,
  post,
  uploadEvidence,
  vnd,
} from './commercial';
import styles from './commercial.module.css';

const providers = {
  vietqr: 'VietQR',
  vnpay: 'VNPay',
  momo: 'MoMo',
  manual_bank: 'Chuyển khoản kèm biên lai',
} as const;
const milestones: Record<string, string> = {
  deposit: 'Đặt cọc',
  balance: 'Thanh toán phần còn lại',
  full: 'Thanh toán toàn bộ',
  top_up: 'Thanh toán bổ sung',
  refund: 'Hoàn tiền',
};
const documents: Record<string, string> = {
  pro_forma: 'Hóa đơn chiếu lệ',
  payment_receipt: 'Biên nhận thanh toán',
  vat_request: 'Bản xuất hóa đơn GTGT',
};
const entries: Record<string, string> = {
  hold: 'Nhận ký quỹ',
  freeze: 'Đóng băng ký quỹ',
  unfreeze: 'Gỡ đóng băng',
  release_farm: 'Chuyển thu nhập vào ví',
  commission: 'Phí nền tảng',
  refund_buyer: 'Ghi nhận hoàn tiền',
  adjustment: 'Điều chuyển ký quỹ',
};
const payoutStates: Record<string, string> = {
  requested: 'Chờ duyệt',
  approved: 'Đã duyệt',
  paid: 'Đã chuyển tiền',
  rejected: 'Đã từ chối',
};
const transactionStates: Record<string, string> = {
  initiated: 'Chờ đối soát',
  settled: 'Đã đối soát',
  refund_pending: 'Chờ hoàn qua ngân hàng',
};

interface Transaction {
  id: string;
  amountVnd: string;
  provider: keyof typeof providers;
  type: string;
  status: string;
  paymentRef: string;
  intentId: string | null;
  expiresAt: string | null;
}
interface Invoice {
  id: string;
  invoiceNumber: string;
  type: string;
  amountVnd: string;
}
interface Intent extends Transaction {
  qrImage?: string;
  checkoutUrl?: string;
  bank?: { code: string; account: string };
  sandbox: boolean;
}
interface PaymentPanelData {
  status: string;
  depositBps: number;
  depositDueAt: string | null;
  totalVnd: string;
  depositVnd: string;
  balanceVnd: string;
  due: { type: string; amountVnd: string } | null;
  history: Transaction[];
  documents: Invoice[];
  sandbox: boolean;
}

export function BuyerPaymentPanel({ orderId }: { orderId: string }) {
  const query = useWorkspaceQuery<PaymentPanelData | null>(`/api/orders/${orderId}/payments`);
  return (
    <section className={workspace.panel}>
      <h2>Thanh toán và chứng từ</h2>
      <QueryContent query={query}>
        {(data) => data && <PaymentContent orderId={orderId} data={data} />}
      </QueryContent>
    </section>
  );
}

function InvoiceLinks({ invoice }: { invoice: Invoice }) {
  return (
    <li className={styles.row}>
      <a href={`/api/invoices/${invoice.id}`} download>
        {documents[invoice.type] ?? 'Hóa đơn GTGT'} · số {invoice.invoiceNumber} (PDF)
      </a>
      {(invoice.type === 'vat_request' || !invoice.type) && (
        <a href={`/api/invoices/${invoice.id}?format=json`} download>
          Tải JSON
        </a>
      )}
    </li>
  );
}

function PaymentContent({ orderId, data }: { orderId: string; data: PaymentPanelData }) {
  const [selection, setSelection] = useState<Intent>();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (selection && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [selection]);
  const settled = new Set(data.history.map(({ intentId }) => intentId));
  const create = useWrite(
    (provider: string) => post<Intent>(`/api/orders/${orderId}/payments`, { provider }),
    setSelection,
  );
  const vat = useWrite(() => post(`/api/orders/${orderId}/invoices/vat-request`));
  return (
    <div className={styles.stack}>
      <dl className={workspace.stats}>
        <dt>Tổng giá trị</dt>
        <dd>{vnd(data.totalVnd)}</dd>
        <dt>
          {data.depositBps === 10000 ? 'Trả trước toàn bộ' : `Đặt cọc ${data.depositBps / 100}%`}
        </dt>
        <dd>{vnd(data.depositVnd)}</dd>
        {data.depositBps < 10000 && (
          <>
            <dt>Phần còn lại trước khi giao</dt>
            <dd>{vnd(data.balanceVnd)}</dd>
          </>
        )}
      </dl>
      {data.status === 'awaiting_deposit' && <p>Hạn đặt cọc {dateTime(data.depositDueAt)}.</p>}
      {data.due && BigInt(data.due.amountVnd) > 0n && (
        <form
          onSubmit={(event) =>
            create.submit(event, String(new FormData(event.currentTarget).get('provider')))
          }
        >
          <h3>
            {milestones[data.due.type]} · {vnd(data.due.amountVnd)}
          </h3>
          <Control as="select" name="provider" label="Phương thức thanh toán" defaultValue="vietqr">
            {Object.entries(providers).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Control>
          <Feedback error={create.error} />
          <Button disabled={create.isPending}>Tạo yêu cầu thanh toán</Button>
        </form>
      )}
      {!!data.history.length && (
        <ul>
          {data.history
            .filter((row) => !settled.has(row.id))
            .map((item) => (
              <li key={item.id}>
                {milestones[item.type]} · {vnd(item.amountVnd)} · {transactionStates[item.status]}
                {item.status === 'initiated' && item.provider === 'manual_bank' && (
                  <Button
                    type="button"
                    tone="quiet"
                    onClick={() => setSelection({ ...item, sandbox: false })}
                  >
                    Tải biên lai
                  </Button>
                )}
              </li>
            ))}
        </ul>
      )}
      <ul>
        {data.documents.map((invoice) => (
          <InvoiceLinks key={invoice.id} invoice={invoice} />
        ))}
      </ul>
      {data.status === 'completed' && (
        <div>
          <Button type="button" tone="quiet" disabled={vat.isPending} onClick={() => vat.mutate()}>
            Yêu cầu hóa đơn GTGT
          </Button>
          <Feedback error={vat.error} success={vat.isSuccess ? 'Đã tạo chứng từ.' : undefined} />
        </div>
      )}
      <dialog
        ref={dialog}
        className={`${workspace.panel} ${controls.dialog}`}
        onClose={() => setSelection(undefined)}
        aria-labelledby="payment-dialog-title"
      >
        {selection && (
          <IntentContent
            key={selection.id}
            intent={selection}
            close={() => dialog.current?.close()}
          />
        )}
      </dialog>
    </div>
  );
}

function IntentContent({ intent, close }: { intent: Intent; close: () => void }) {
  const simulate = useWrite(() => post(`/api/payments/${intent.id}/simulate`), close);
  const receipt = useWrite((files: File[]) =>
    uploadEvidence('payment-bank-proof', intent.id, files),
  );
  return (
    <div className={styles.stack}>
      <h2 id="payment-dialog-title">{providers[intent.provider]}</h2>
      <p>
        {vnd(intent.amountVnd)} · Mã tham chiếu <strong>{intent.paymentRef}</strong>
      </p>
      {intent.qrImage && (
        <img className={styles.qr} src={intent.qrImage} alt="Mã VietQR thanh toán đơn hàng" />
      )}
      {intent.checkoutUrl && <a href={intent.checkoutUrl}>Mở cổng thanh toán</a>}
      {intent.bank && (
        <p>
          Ngân hàng {intent.bank.code} · Số tài khoản <strong>{intent.bank.account}</strong>
        </p>
      )}
      {intent.provider === 'manual_bank' && (
        <form
          onSubmit={(event) =>
            receipt.submit(event, evidenceFiles(new FormData(event.currentTarget), 'receipt'))
          }
        >
          <EvidenceField name="receipt" label="Ảnh biên lai chuyển khoản" required />
          <Button disabled={receipt.isPending}>Gửi biên lai riêng tư</Button>
          <Feedback
            error={receipt.error}
            success={receipt.isSuccess ? 'Đã gửi, đang chờ tài chính đối soát.' : undefined}
          />
        </form>
      )}
      {intent.sandbox && (
        <div>
          <Button type="button" disabled={simulate.isPending} onClick={() => simulate.mutate()}>
            Mô phỏng thanh toán thành công
          </Button>
          <Feedback error={simulate.error} />
        </div>
      )}
      <Button type="button" tone="quiet" onClick={close}>
        Đóng
      </Button>
    </div>
  );
}

interface Payout {
  id: string;
  amountVnd: string;
  status: string;
  bankRefCode: string | null;
  bankSnapshot?: { bankCode: string; bankAccountNumber: string; bankAccountHolder: string };
}
interface WalletData {
  wallet: { pendingEscrowVnd: string; availableBalanceVnd: string; totalWithdrawnVnd: string };
  payouts: Payout[];
  ledger: {
    id: string;
    orderId: string | null;
    retailOrderId: string | null;
    tourBookingId?: string | null;
    entryType: string;
    amountVnd: string;
    createdAt: string;
  }[];
}
interface FinanceData {
  payments: Transaction[];
  manual: (Transaction & { proof: Media | null })[];
  payouts: Payout[];
  invoices: Invoice[];
}

export function WalletPage() {
  return (
    <Protected roles={['artisan']} active>
      <Wallet />
    </Protected>
  );
}
function Wallet() {
  const data = useWorkspaceQuery<WalletData>('/api/my/wallet');
  const factor = useFactorStatus();
  const create = useWrite((amountVnd: string) => post('/api/my/wallet/payouts', { amountVnd }));
  return (
    <Workspace title="Ví nhà vườn">
      <QueryContent query={data}>
        {({ wallet, payouts, ledger }) => (
          <div className={styles.stack}>
            <section className={workspace.panel}>
              <div className={styles.cards}>
                <div className={styles.card}>
                  <h3>Đang ký quỹ</h3>
                  <strong>{vnd(wallet.pendingEscrowVnd)}</strong>
                </div>
                <div className={styles.card}>
                  <h3>Có thể rút</h3>
                  <strong>{vnd(wallet.availableBalanceVnd)}</strong>
                </div>
                <div className={styles.card}>
                  <h3>Đã rút</h3>
                  <strong>{vnd(wallet.totalWithdrawnVnd)}</strong>
                </div>
              </div>
            </section>
            <section className={workspace.panel}>
              <h2>Yêu cầu rút tiền</h2>
              <p>
                Tối thiểu 100.000 ₫ mỗi lần. Tiền được chuyển đến tài khoản ngân hàng đã được BQL
                duyệt.
              </p>
              {factor.data?.enabled && !factor.data.verified && <TwoFactor inline />}
              <form
                onSubmit={(event) =>
                  create.submit(
                    event,
                    String(new FormData(event.currentTarget).get('amountVnd')).trim(),
                  )
                }
              >
                <Control
                  name="amountVnd"
                  label="Số tiền muốn rút (đồng)"
                  inputMode="numeric"
                  errors={create.fields}
                  required
                />
                <Feedback
                  error={create.error}
                  success={create.isSuccess ? 'Đã gửi yêu cầu rút tiền.' : undefined}
                />
                <Button disabled={create.isPending}>Gửi yêu cầu rút tiền</Button>
              </form>
              <ul>
                {payouts.map((item) => (
                  <li key={item.id}>
                    {vnd(item.amountVnd)} · {payoutStates[item.status]} {item.bankRefCode}
                  </li>
                ))}
              </ul>
            </section>
            <section className={workspace.panel}>
              <h2>Lịch sử ký quỹ và phí</h2>
              {ledger.length ? (
                <ul>
                  {ledger.map((item) => {
                    const label = entries[item.entryType] ?? item.entryType;
                    return (
                      <li key={item.id}>
                        {item.retailOrderId ? (
                          <Link to={`/quan-ly/don-ban-le/${item.retailOrderId}`}>{label}</Link>
                        ) : item.tourBookingId ? (
                          <Link to="/quan-ly/tham-quan">{label} (Tham quan vườn)</Link>
                        ) : item.orderId ? (
                          <Link to={`/quan-ly/phan-viec/${item.orderId}`}>{label}</Link>
                        ) : (
                          <span>{label}</span>
                        )}{' '}
                        · {vnd(item.amountVnd)} · {dateTime(item.createdAt)}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <Empty title="Chưa có giao dịch">{null}</Empty>
              )}
            </section>
          </div>
        )}
      </QueryContent>
    </Workspace>
  );
}

export function FinancePage() {
  return (
    <Protected roles={[...FINANCE_ROLES]} active>
      <Finance />
    </Protected>
  );
}
function Finance() {
  const query = useWorkspaceQuery<FinanceData>('/api/admin/finance');
  const user = useSession().data?.user;
  return (
    <Workspace title="Tài chính">
      <section className={workspace.panel}>
        <TwoFactor inline />
      </section>
      <QueryContent query={query}>
        {(data) => (
          <div className={styles.stack}>
            <section className={workspace.panel}>
              <h2>Biên lai chờ đối soát</h2>
              {data.manual.filter((item) => item.proof).length === 0 && (
                <Empty title="Chưa có biên lai chờ đối soát">{null}</Empty>
              )}
              {data.manual.map(
                (item) =>
                  item.proof && (
                    <article key={item.id} className={styles.card}>
                      <h3>{item.paymentRef}</h3>
                      <p>{vnd(item.amountVnd)}</p>
                      <EvidencePhotos photos={[item.proof]} label="Biên lai" />
                      <Command
                        endpoint={`/api/admin/payments/${item.id}/verify`}
                        label="Xác nhận đã nhận tiền"
                        confirm="Ghi khoản chuyển khoản vào sổ ký quỹ của đơn."
                      />
                    </article>
                  ),
              )}
            </section>
            <section className={workspace.panel}>
              <h2>Yêu cầu rút tiền</h2>
              {data.payouts.length ? (
                <div className={styles.cards}>
                  {data.payouts.map((item) => (
                    <PayoutCard key={item.id} item={item} />
                  ))}
                </div>
              ) : (
                <Empty title="Chưa có yêu cầu rút tiền">{null}</Empty>
              )}
            </section>
            <section className={workspace.panel}>
              <h2>Đối soát giao dịch</h2>
              <ul>
                {data.payments.map((item) => (
                  <li key={item.id}>
                    {item.paymentRef} · {vnd(item.amountVnd)} · {transactionStates[item.status]}
                  </li>
                ))}
              </ul>
              {user && <Link to="/quan-tri/phan-anh">Xem quyết định khiếu nại cần quyết toán</Link>}
            </section>
            <section className={workspace.panel}>
              <h2>Yêu cầu hóa đơn GTGT</h2>
              {data.invoices.length ? (
                <ul>
                  {data.invoices.map((invoice) => (
                    <InvoiceLinks key={invoice.id} invoice={invoice} />
                  ))}
                </ul>
              ) : (
                <Empty title="Chưa có yêu cầu hóa đơn GTGT">{null}</Empty>
              )}
            </section>
          </div>
        )}
      </QueryContent>
    </Workspace>
  );
}

function PayoutCard({ item }: { item: Payout }) {
  const endpoint = `/api/admin/payouts/${item.id}/transition`;
  const pay = useWrite((bankRefCode: string) => post(endpoint, { status: 'paid', bankRefCode }));
  return (
    <article className={styles.card}>
      <h3>
        {vnd(item.amountVnd)} · {payoutStates[item.status]}
      </h3>
      {item.bankSnapshot && (
        <p>
          {item.bankSnapshot.bankCode} · {item.bankSnapshot.bankAccountNumber} ·{' '}
          {item.bankSnapshot.bankAccountHolder}
        </p>
      )}
      {item.status === 'requested' && (
        <Command
          endpoint={endpoint}
          body={{ status: 'approved' }}
          label="Duyệt rút tiền"
          confirm="Duyệt yêu cầu để chuyển khoản theo thông tin nhà vườn."
        />
      )}
      {item.status === 'approved' && (
        <form
          onSubmit={(event) =>
            pay.submit(event, String(new FormData(event.currentTarget).get('bankRefCode')).trim())
          }
        >
          <Control name="bankRefCode" label="Mã giao dịch ngân hàng" errors={pay.fields} required />
          <Feedback error={pay.error} />
          <Button disabled={pay.isPending}>Ghi nhận đã chuyển tiền</Button>
        </form>
      )}
      {['requested', 'approved'].includes(item.status) && (
        <Command
          endpoint={endpoint}
          body={{ status: 'rejected' }}
          label="Từ chối rút tiền"
          confirm="Khoản đã giữ sẽ quay lại số dư khả dụng của nhà vườn."
        />
      )}
      {item.bankRefCode && <p>Mã giao dịch {item.bankRefCode}</p>}
    </article>
  );
}
