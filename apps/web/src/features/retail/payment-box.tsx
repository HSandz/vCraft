import { Button } from '../../components/ui';
import { dateTime } from '../../lib/format';
import { simulatePayment } from '../payments/api';
import { vnd } from '../payments/commercial';
import { SepayTransferPanel } from '../payments/sepay-transfer';
import { Feedback, useWrite } from '../workspace/forms';
import { paymentMethods, type RetailPayment } from './api';
import styles from './retail.module.css';

/** Hướng dẫn thanh toán của một lần đặt mua: số tiền, hạn, mã đối chiếu và mã QR hoặc cổng. */
export function PaymentBox({ payment }: { payment: RetailPayment }) {
  const simulate = useWrite(() => simulatePayment(payment.id));
  return (
    <section className={styles.payment}>
      <p>
        {paymentMethods[payment.provider].label} · {vnd(payment.amountVnd)} · Hạn{' '}
        {dateTime(payment.expiresAt)}
      </p>
      {payment.transfer ? (
        <SepayTransferPanel
          paymentId={payment.id}
          transfer={payment.transfer}
          expiresAt={payment.expiresAt}
        />
      ) : (
        <p>
          Mã thanh toán <strong>{payment.paymentRef}</strong>
        </p>
      )}
      {payment.qrImage && (
        <img src={payment.qrImage} alt="Mã VietQR thanh toán nhóm đơn" width={180} height={180} />
      )}
      {payment.checkoutUrl && <a href={payment.checkoutUrl}>Mở cổng thanh toán</a>}
      {payment.sandbox && !simulate.isSuccess && (
        <Button type="button" onClick={() => simulate.mutate(undefined)} busy={simulate.isPending}>
          Mô phỏng thanh toán
        </Button>
      )}
      <Feedback
        error={simulate.error}
        success={simulate.isSuccess ? 'Đã ghi nhận thanh toán.' : undefined}
      />
    </section>
  );
}
