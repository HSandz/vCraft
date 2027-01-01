import controls from '../../components/ui.module.css';
import { useState } from 'react';
import { FactList } from '../../components/fact-list';
import { PanelPresence, usePanelDialog } from '../../components/panel-presence';
import { Button, Notice, StatusPill } from '../../components/ui';
import { paymentRefresh } from '../../lib/deadline';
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
  recreatePayment,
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
import {
  PaymentClosed,
  PaymentOnHold,
  SandboxSimulateButton,
  SepayTransferPanel,
  usePaymentMethods,
  usePaymentStatus,
  ReceiptPending,
} from './sepay-transfer';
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
  serverNow: string;
  paymentBlocked: boolean;
  depositExpired: boolean;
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
  useWorkspaceQuery<PaymentPanelData | null>(`/api/orders/${orderId}/payments`, enabled, (data) => {
    if (!data) return false;
    const answered = new Set(data.history.map(({ intentId }) => intentId));
    const open = data.history.filter(
      (item) => item.status === 'initiated' && !answered.has(item.id),
    );
    return paymentRefresh(
      data.serverNow,
      [
        data.status === 'awaiting_deposit' && !data.depositExpired ? data.depositDueAt : null,
        ...open.filter((item) => item.type === data.due?.type).map((item) => item.expiresAt),
      ],
      open.some((item) => item.receipt === 'waiting'),
    );
  });

/** Đã gửi biên lai cho khoản đang đến hạn: chưa mời trả lần nữa để khách không chuyển tiền hai lần. */
export function receiptPending(data: PaymentPanelData | null | undefined) {
  if (!data) return false;
  const settled = new Set(data.history.map(({ intentId }) => intentId));
  return data.history.some(
    (row) => row.receipt === 'waiting' && row.type === data.due?.type && !settled.has(row.id),
  );
}

export function BuyerPaymentPanel({
  orderId,
  query,
}: {
  orderId: string;
  query: ReturnType<typeof useOrderPayments>;
}) {
  return (
    <section className={workspace.panel} id="thanh-toan">
      <h2>Thanh toán và chứng từ</h2>
      <QueryContent query={query}>
        {(data) => data && <PaymentContent orderId={orderId} data={data} />}
      </QueryContent>
    </section>
  );
}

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
  const canPay = !reconciling && !data.paymentBlocked && !data.depositExpired;
  const needsReceipt = (item: Transaction) =>
    item.status === 'initiated' &&
    item.provider === 'manual_bank' &&
    item.type === data.due?.type &&
    item.amountVnd === data.due.amountVnd &&
    item.receipt !== 'waiting' &&
    !!item.expiresAt &&
    Date.parse(item.expiresAt) > Date.parse(data.serverNow);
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
      {reconciling && <ReceiptPending />}
      {data.paymentBlocked && <PaymentOnHold />}
      {data.depositExpired && !reconciling && !data.paymentBlocked && (
        <Notice tone="warning" title="Đã hết hạn đặt cọc">
          Vui lòng không chuyển tiền theo mã cũ. Nếu đã chuyển, hãy chờ kết quả đối soát.
        </Notice>
      )}
      {data.due && BigInt(data.due.amountVnd) > 0n && canPay && (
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
            !reconciling && !data.depositExpired && transactions.some(needsReceipt)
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
        {selection &&
          !data.depositExpired &&
          (!data.paymentBlocked || selection.provider === 'manual_bank') && (
            <PaymentIntentDialog
              key={selection.id}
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
  intent,
  onReplace,
  onClose,
}: {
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
      <IntentContent intent={intent} onReplace={onReplace} close={onClose} />
    </dialog>
  );
}

function IntentContent({
  intent,
  onReplace,
  close,
}: {
  intent: Intent;
  onReplace: (next: Intent) => void;
  close: () => void;
}) {
  const simulate = useWrite(
    () => simulatePayment(intent.id),
    (result) => {
      if (result.refundPending)
        notify.warning('Khoản chuyển đang chờ đối soát hoàn. Vui lòng không chuyển thêm.');
      else notify.success('Đã ghi nhận thanh toán.');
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
  const status = usePaymentStatus(intent.id, !intent.transfer);
  // Chỉ thẻ SePay theo dõi mã chuyển khoản, kể cả khi tạo lại mã.
  const current = intent.transfer ? undefined : status.data;
  const blocked = current?.paymentBlocked;
  const expired = current?.status === 'expired';
  const paid = current?.status === 'paid';
  const closed = current?.paymentClosed;
  const payable =
    !blocked && !expired && !paid && !closed && !current?.reviewPending && !current?.receiptPending;
  const sandboxAction = intent.sandbox && (
    <div>
      <SandboxSimulateButton
        busy={simulate.isPending}
        onClick={() => simulate.mutate()}
        label="Mô phỏng thanh toán thành công"
      />
      <Feedback error={simulate.error} />
    </div>
  );
  return (
    <div className={styles.stack}>
      <h2 id="payment-dialog-title">{providers[intent.provider]}</h2>
      {blocked && <PaymentOnHold />}
      {closed && <PaymentClosed />}
      {current?.receiptPending && <ReceiptPending />}
      {current?.reviewPending && !blocked && !closed && (
        <Notice tone="warning">
          Có khoản chuyển đang chờ đối soát. Vui lòng chờ tài chính xác minh trước khi chuyển thêm.
        </Notice>
      )}
      {paid && <Notice tone="success">Đã ghi nhận thanh toán.</Notice>}
      {expired && !closed && !current?.reviewPending && !current?.receiptPending && !blocked && (
        <Notice tone="warning" title="Yêu cầu thanh toán đã hết hạn">
          Đóng cửa sổ và kiểm tra lại khoản cần trả. Không chuyển tiền theo mã cũ.
        </Notice>
      )}
      {payable && !intent.transfer && (
        <p>
          {vnd(intent.amountVnd)} · Mã tham chiếu <strong>{intent.paymentRef}</strong>
        </p>
      )}
      {intent.transfer && intent.expiresAt && (
        <SepayTransferPanel
          paymentId={intent.id}
          transfer={intent.transfer}
          expiresAt={intent.expiresAt}
          sandboxAction={sandboxAction}
          recreate={async () => {
            const next = await recreatePayment<Intent>(intent.id);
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
      {payable && intent.qrImage && (
        <img className={styles.qr} src={intent.qrImage} alt="Mã VietQR thanh toán đơn hàng" />
      )}
      {payable && intent.checkoutUrl && <a href={intent.checkoutUrl}>Mở cổng thanh toán</a>}
      {payable && intent.bank && (
        <p>
          Ngân hàng {intent.bank.code} · Số tài khoản <strong>{intent.bank.account}</strong>
        </p>
      )}
      {!paid &&
        !closed &&
        !expired &&
        !current?.receiptPending &&
        intent.provider === 'manual_bank' && (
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
      {payable && !intent.transfer && sandboxAction}
      <Button type="button" tone="quiet" onClick={close}>
        Đóng
      </Button>
    </div>
  );
}
