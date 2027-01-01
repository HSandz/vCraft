import type { EntityManager, ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { MediaFile } from '../media/media.entity.js';
import { PaymentTransaction } from './payments.entities.js';

/** Ảnh biên lai khách đã nộp; bị từ chối thì đổi sang loại thứ hai để giữ làm bằng chứng và cho nộp lại. */
export const BANK_PROOF = 'payment-bank-proof';
export const REJECTED_PROOF = 'payment-proof-rejected';

/**
 * Điều kiện "biên lai đã nộp, tài chính chưa trả lời" cho giao dịch mang bí danh `payment`. Không lọc theo hạn
 * thanh toán hay trạng thái đơn: khách có thể đã chuyển tiền thật, nên biên lai chỉ rời hàng chờ khi được xác
 * nhận hoặc bị từ chối.
 */
export function receiptWaiting<T extends ObjectLiteral>(
  query: SelectQueryBuilder<T>,
  payment: string,
): string {
  const answered = query
    .subQuery()
    .select('1')
    .from(PaymentTransaction, 'answer')
    .where(`answer.intentId = ${payment}.id`)
    .getQuery();
  const proof = query
    .subQuery()
    .select('1')
    .from(MediaFile, 'proof')
    .where(`proof.ownerId = ${payment}.id`)
    .andWhere(`proof.ownerType = '${BANK_PROOF}'`)
    .getQuery();
  return `(${payment}.provider = 'manual_bank' AND ${payment}.status = 'initiated' AND NOT EXISTS ${answered} AND EXISTS ${proof})`;
}

/** `EXISTS (…)`: đơn sỉ mang bí danh `order` có biên lai chờ đối soát, nên chưa bị coi là không trả cọc. */
export function orderReceiptWaiting<T extends ObjectLiteral>(
  query: SelectQueryBuilder<T>,
  order: string,
): string {
  const receipt = query.subQuery().select('1').from(PaymentTransaction, 'receipt');
  return `EXISTS ${receipt
    .where(`receipt.orderId = ${order}.id`)
    .andWhere(receiptWaiting(receipt, 'receipt'))
    .getQuery()}`;
}

/** Một biên lai chờ xác minh chỉ ngăn nhắc trả lại cùng mốc của đúng đơn. */
export function hasPendingReceipt(
  manager: EntityManager,
  orderId: string,
  type: PaymentTransaction['type'],
) {
  const payments = manager.createQueryBuilder(PaymentTransaction, 'payment');
  return payments
    .where('payment.orderId = :orderId AND payment.type = :type', { orderId, type })
    .andWhere(receiptWaiting(payments, 'payment'))
    .getExists();
}
