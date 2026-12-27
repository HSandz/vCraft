import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Notice } from '../../components/ui';
import { dateTime } from '../../lib/format';
import { notify } from '../../lib/notify';
import { simulatePayment } from '../payments/api';
import { vnd } from '../payments/commercial';
import { PaymentLogo } from '../payments/payment-logo';
import {
  SandboxSimulateButton,
  SepayTransferPanel,
  type RecreatedSepayPayment,
} from '../payments/sepay-transfer';
import { Feedback, useWrite } from '../workspace/forms';
import { paymentMethods, type RetailPayment } from './api';
import styles from './retail.module.css';

/** Hướng dẫn thanh toán của một lần đặt mua: SePay dùng thẻ 2 cột, cổng khác hiện QR/liên kết. */
export function PaymentBox({
  payment,
  onPaid,
  paidActions,
}: {
  payment: RetailPayment;
  onPaid?: () => void;
  paidActions?: ReactNode;
}) {
  const client = useQueryClient();
  const [activeId, setActiveId] = useState(payment.id);
  const [paid, setPaid] = useState(false);

  const handlePaid = () => {
    setPaid(true);
    onPaid?.();
  };

  const simulate = useWrite(
    () => simulatePayment(activeId),
    () => {
      notify.success('Đã xác nhận thanh toán', { id: `payment-paid-${activeId}` });
      void client.invalidateQueries({ queryKey: ['payment-status', activeId] });
      void client.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== 'payment-status',
      });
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
          {paid && (
            <Notice tone="success" title="Đã ghi nhận thanh toán.">
              Đơn hàng của bạn đã được xác nhận.
            </Notice>
          )}
          {sandboxNode && <div className={styles.sandboxRow}>{sandboxNode}</div>}
        </>
      )}
      <Feedback error={simulate.error} />
    </section>
  );
}
