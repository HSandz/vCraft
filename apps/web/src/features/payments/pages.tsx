import controls from '../../components/ui.module.css';
import { useState } from 'react';
import { FactList } from '../../components/fact-list';
import { PanelPresence, usePanelDialog } from '../../components/panel-presence';
import { Button, Notice, StatusPill } from '../../components/ui';
import { notify } from '../../lib/notify';
import { useWorkspaceQuery } from '../workspace/data';
import { DataTable, type Column } from '../workspace/data-table';
import { Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import { uploadEvidence } from '../workspace/api';
import { EvidenceField, evidenceFiles, vnd } from './commercial';
import {
  createOrderPayment,
  milestones,
  providers,
  requestVatInvoice,
  simulatePayment,
  transactionLabel,
  transactionTone,
  type Invoice,
  type SepayTransfer,
  type Transaction,
} from './api';
import styles from './commercial.module.css';
import { InvoiceLinks } from './invoice-links';
import { RefundReminder } from './refunds';
import { SandboxSimulateButton, SepayTransferPanel, usePaymentMethods } from './sepay-transfer';
import { PaymentLogoPills, type PaymentLogoKind } from './payment-logo';

interface Intent extends Transaction {
  qrImage?: string;
  checkoutUrl?: string;
  bank?: { code: string; account: string };
  transfer?: SepayTransfer;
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
  needsRefundAccount: boolean;
}

export const useOrderPayments = (orderId: string, enabled = true) =>
  useWorkspaceQuery<PaymentPanelData | null>(`/api/orders/${orderId}/payments`, enabled);

/** Đã gửi biên lai cho khoản đang đến hạn: chưa mời trả lần nữa để khách không chuyển tiền hai lần. */
export function receiptPending(data: PaymentPanelData | null | undefined) {
  if (!data) return false;
  const settled = new Set(data.history.map(({ intentId }) => intentId));
  return data.history.some(
    (row) => row.receipt === 'waiting' && row.type === data.due?.type && !settled.has(row.id),
  );
}

export function BuyerPaymentPanel({ orderId }: { orderId: string }) {
  const query = useOrderPayments(orderId);
  return (
    <section className={workspace.panel} id="thanh-toan">
      <h2>Thanh toán và chứng từ</h2>
      <QueryContent query={query}>
        {(data) => data && <PaymentContent orderId={orderId} data={data} />}
      </QueryContent>
    </section>
  );
}

const needsReceipt = (item: Transaction) =>
  item.status === 'initiated' &&
  item.provider === 'manual_bank' &&
  item.receipt !== 'waiting' &&
  new Date(item.expiresAt!) > new Date();

const transactionColumns: Column<Transaction>[] = [
  { key: 'type', header: 'Khoản', title: true, cell: (item) => milestones[item.type] },
  { key: 'provider', header: 'Phương thức', cell: (item) => providers[item.provider] },
  { key: 'amount', header: 'Số tiền', numeric: true, cell: (item) => vnd(item.amountVnd) },
  {
    key: 'status',
    header: 'Trạng thái',
    bare: true,
    cell: (item) => (
      <div>
        <StatusPill
          status={item.receipt === 'rejected' ? 'rejected' : transactionTone(item.status)}
          label={transactionLabel(item)}
        />
        {item.receiptRejectReason && (
          <span className={workspace.tableMeta}>Lý do: {item.receiptRejectReason}</span>
        )}
      </div>
    ),
  },
];

function PaymentContent({ orderId, data }: { orderId: string; data: PaymentPanelData }) {
  const [selection, setSelection] = useState<Intent>();
  const settled = new Set(data.history.map(({ intentId }) => intentId));
  const transactions = data.history.filter((row) => !settled.has(row.id));
  const create = useWrite(
    (provider: string) => createOrderPayment<Intent>(orderId, provider),
    setSelection,
  );
  const vat = useWrite(
    () => requestVatInvoice(orderId),
    () => notify.success('Đã tạo yêu cầu hóa đơn GTGT.'),
  );
  const sepayOn = usePaymentMethods().data?.sepay === true;
  const [pickedProvider, setPickedProvider] = useState<Exclude<PaymentLogoKind, 'cod'>>();
  const providerChoice: Exclude<PaymentLogoKind, 'cod'> =
    pickedProvider && (pickedProvider !== 'sepay' || sepayOn)
      ? pickedProvider
      : sepayOn
        ? 'sepay'
        : 'vietqr';
  const reconciling = receiptPending(data);
  return (
    <div className={styles.stack}>
      {data.needsRefundAccount && <RefundReminder />}
      <FactList
        items={[
          { label: 'Tổng giá trị', value: vnd(data.totalVnd) },
          {
            label:
              data.depositBps === 10000 ? 'Trả trước toàn bộ' : `Đặt cọc ${data.depositBps / 100}%`,
            value: vnd(data.depositVnd),
          },
          {
            label: 'Phần còn lại trước khi giao',
            value: data.depositBps < 10000 && vnd(data.balanceVnd),
          },
        ]}
      />
      {reconciling && (
        <Notice title="Đang đối soát biên lai của bạn">
          Bạn không cần chuyển lại. Đơn được giữ cho đến khi Ban quản lý kiểm tra xong và báo kết
          quả.
        </Notice>
      )}
      {data.due && BigInt(data.due.amountVnd) > 0n && !reconciling && (
        <form
          onSubmit={(event) =>
            create.submit(event, String(new FormData(event.currentTarget).get('provider')))
          }
        >
          <h3>
            {milestones[data.due.type]} · {vnd(data.due.amountVnd)}
          </h3>
          <Control
            as="select"
            name="provider"
            label="Phương thức thanh toán"
            value={providerChoice}
            onChange={(event) =>
              setPickedProvider(event.target.value as Exclude<PaymentLogoKind, 'cod'>)
            }
          >
            {Object.entries(providers)
              .filter(([value]) => value !== 'sepay' || sepayOn)
              .map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
          </Control>
          <PaymentLogoPills
            options={(
              [
                ['sepay', 'SePay'],
                ['vietqr', 'VietQR'],
                ['vnpay', 'VNPay'],
                ['momo', 'MoMo'],
              ] as const
            )
              .filter(([k]) => k !== 'sepay' || sepayOn)
              .map(([key, label]) => ({ key, label }))}
            value={providerChoice}
            onChange={(next) => setPickedProvider(next)}
          />
          <Feedback error={create.error} />
          <Button disabled={create.isPending}>Tạo yêu cầu thanh toán</Button>
        </form>
      )}
      {transactions.length > 0 && (
        <DataTable
          label="Các khoản thanh toán"
          columns={transactionColumns}
          rows={transactions}
          rowKey={(item) => item.id}
          rowActions={
            transactions.some(needsReceipt)
              ? (item) =>
                  needsReceipt(item) && (
                    <Button
                      type="button"
                      tone="quiet"
                      onClick={() => setSelection({ ...item, sandbox: false })}
                    >
                      Tải biên lai
                    </Button>
                  )
              : undefined
          }
        />
      )}
      {data.documents.length > 0 && (
        <>
          <h3>Chứng từ</h3>
          <ul className={styles.files}>
            {data.documents.map((invoice) => (
              <InvoiceLinks key={invoice.id} invoice={invoice} />
            ))}
          </ul>
        </>
      )}
      {data.status === 'completed' && (
        <div>
          <Button type="button" tone="quiet" disabled={vat.isPending} onClick={() => vat.mutate()}>
            Yêu cầu hóa đơn GTGT
          </Button>
          <Feedback error={vat.error} />
        </div>
      )}
      <PanelPresence>
        {selection && (
          <PaymentIntentDialog
            key={selection.id}
            orderId={orderId}
            intent={selection}
            onReplace={setSelection}
            onClose={() => setSelection(undefined)}
          />
        )}
      </PanelPresence>
    </div>
  );
}

function PaymentIntentDialog({
  orderId,
  intent,
  onReplace,
  onClose,
}: {
  orderId: string;
  intent: Intent;
  onReplace: (next: Intent) => void;
  onClose: () => void;
}) {
  const { ref, onClose: handleClose, inert } = usePanelDialog(true, onClose);
  return (
    <dialog
      ref={ref}
      inert={inert}
      className={`${workspace.panel} ${controls.dialog}`}
      onClose={handleClose}
      aria-labelledby="payment-dialog-title"
    >
      <IntentContent orderId={orderId} intent={intent} onReplace={onReplace} close={onClose} />
    </dialog>
  );
}

function IntentContent({
  orderId,
  intent,
  onReplace,
  close,
}: {
  orderId: string;
  intent: Intent;
  onReplace: (next: Intent) => void;
  close: () => void;
}) {
  const simulate = useWrite(
    () => simulatePayment(intent.id),
    () => {
      notify.success('Đã ghi nhận thanh toán.');
      close();
    },
  );
  const receipt = useWrite(
    (files: File[]) => uploadEvidence('payment-bank-proof', intent.id, files),
    () => {
      notify.success('Đã gửi biên lai. Đơn được giữ cho đến khi tài chính đối soát xong.');
      close();
    },
  );
  return (
    <div className={styles.stack}>
      <h2 id="payment-dialog-title">{providers[intent.provider]}</h2>
      {!intent.transfer && (
        <p>
          {vnd(intent.amountVnd)} · Mã tham chiếu <strong>{intent.paymentRef}</strong>
        </p>
      )}
      {intent.transfer && intent.expiresAt && (
        <SepayTransferPanel
          paymentId={intent.id}
          transfer={intent.transfer}
          expiresAt={intent.expiresAt}
          recreate={async () => {
            const next = await createOrderPayment<Intent>(orderId, intent.provider);
            onReplace(next);
            return {
              id: next.id,
              expiresAt: next.expiresAt ?? intent.expiresAt!,
              paymentRef: next.paymentRef,
              amountVnd: next.amountVnd,
              transfer: next.transfer,
              sandbox: next.sandbox,
            };
          }}
        />
      )}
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
          <Feedback error={receipt.error} />
        </form>
      )}
      {intent.sandbox && (
        <div>
          <SandboxSimulateButton
            busy={simulate.isPending}
            onClick={() => simulate.mutate()}
            label="Mô phỏng thanh toán thành công"
          />
          <Feedback error={simulate.error} />
        </div>
      )}
      <Button type="button" tone="quiet" onClick={close}>
        Đóng
      </Button>
    </div>
  );
}
