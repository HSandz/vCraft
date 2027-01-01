import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Notice } from '../../components/ui';
import { dateTime } from '../../lib/format';
import { notify } from '../../lib/notify';
import { recreatePayment, simulatePayment } from '../payments/api';
import { vnd } from '../payments/commercial';
import { PaymentLogo } from '../payments/payment-logo';
import {
  SandboxSimulateButton,
  SepayTransferPanel,
  PaymentClosed,
  PaymentOnHold,
  usePaymentStatus,
  type RecreatedSepayPayment,
} from '../payments/sepay-transfer';
import { Feedback, useWrite } from '../workspace/forms';
import { paymentMethods, type RetailPayment } from './api';
import styles from './retail.module.css';

/** Hướng dẫn thanh toán của một lần đặt mua: SePay dùng thẻ 2 cột, cổng khác hiện QR/liên kết. */
export function PaymentBox({
  payment: original,
  onPaid,
  paidActions,
}: {
  payment: RetailPayment;
  onPaid?: () => void;
  paidActions?: ReactNode;
}) {
  const client = useQueryClient();
  const [payment, setPayment] = useState(original);
  const [activeId, setActiveId] = useState(original.id);
  const [paid, setPaid] = useState(false);
  const status = usePaymentStatus(activeId, !payment.transfer && !paid);
  const announced = useRef(false);
  const recreate = useWrite(
    () => recreatePayment<RetailPayment>(activeId),
    (next) => {
      setPayment(next);
      setActiveId(next.id);
    },
  );

  const handlePaid = () => {
    if (announced.current) return;
    announced.current = true;
    setPaid(true);
    onPaid?.();
  };

  useEffect(() => {
    if (!payment.transfer && status.data?.status === 'paid' && !announced.current) {
      announced.current = true;
      onPaid?.();
    }
  }, [payment.transfer, status.data?.status, onPaid]);

  const simulate = useWrite(
    () => simulatePayment(activeId),
    (result) => {
      void client.invalidateQueries({ queryKey: ['payment-status', activeId] });
      void client.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== 'payment-status',
      });
      if (result.refundPending) {
        notify.warning('Khoản chuyển đang chờ đối soát hoàn. Vui lòng không chuyển thêm.');
        return;
      }
      notify.success('Đã xác nhận thanh toán', { id: `payment-paid-${activeId}` });
      handlePaid();
    },
  );

  const handleRecreated = (next: RecreatedSepayPayment) => {
    setActiveId(next.id);
  };

  const sandboxNode =
    payment.sandbox && !paid && !simulate.isSuccess ? (
      <SandboxSimulateButton busy={simulate.isPending} onClick={() => simulate.mutate(undefined)} />
    ) : null;

  if (!payment.transfer) {
    if (paid || status.data?.status === 'paid')
      return (
        <Notice tone="success" title="Đã ghi nhận thanh toán.">
          Đơn hàng của bạn đã được xác nhận. {paidActions}
        </Notice>
      );
    if (status.data?.paymentBlocked) return <PaymentOnHold />;
    if (status.data?.paymentClosed) return <PaymentClosed />;
    if (simulate.data?.refundPending || status.data?.reviewPending)
      return (
        <Notice tone="warning" title="Khoản chuyển đang chờ đối soát">
          Thanh toán chưa được xác nhận. Vui lòng chờ kết quả trước khi chuyển thêm.
        </Notice>
      );
    if (status.data?.status === 'expired')
      return (
        <Notice tone="warning" title="Yêu cầu thanh toán đã hết hạn">
          <p>Không chuyển tiền theo mã cũ. Nếu đơn vẫn được giữ, bạn có thể tạo mã mới.</p>
          <Button type="button" busy={recreate.isPending} onClick={() => recreate.mutate()}>
            Tạo yêu cầu thanh toán mới
          </Button>
          <Feedback error={recreate.error} />
        </Notice>
      );
  }

  return (
    <section className={styles.payment}>
      {payment.transfer ? (
        <SepayTransferPanel
          paymentId={payment.id}
          transfer={payment.transfer}
          expiresAt={payment.expiresAt}
          onPaid={handlePaid}
          onRecreated={handleRecreated}
          paidActions={paidActions}
          sandboxAction={sandboxNode}
        />
      ) : (
        <>
          <p className={styles.providerHeading}>
            <PaymentLogo method={payment.provider} size="sm" />
            <span>
              {paymentMethods[payment.provider].label} · {vnd(payment.amountVnd)} · Hạn{' '}
              {dateTime(payment.expiresAt)}
            </span>
          </p>
          <p>
            Mã thanh toán <strong>{payment.paymentRef}</strong>
          </p>
          {payment.qrImage && (
            <img
              src={payment.qrImage}
              alt="Mã VietQR thanh toán nhóm đơn"
              width={220}
              height={220}
            />
          )}
          {payment.checkoutUrl && <a href={payment.checkoutUrl}>Mở cổng thanh toán</a>}
          {sandboxNode && <div className={styles.sandboxRow}>{sandboxNode}</div>}
        </>
      )}
      <Feedback error={simulate.error} />
    </section>
  );
}
