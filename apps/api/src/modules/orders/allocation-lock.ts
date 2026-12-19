import type { EntityManager } from 'typeorm';
import { conflict } from '../../common/http.js';
import { assertCompleteRequest, type QuotationRequest } from '../quotations/quotation.entities.js';
import type { RequestLocker } from '../quotations/request-locker.js';
import { Allocation } from './order.entities.js';

/** Chạy một lệnh trên phần phân bổ dưới khóa của yêu cầu gốc, đọc lại phần phân bổ ngay trong khóa (KT-07). */
export async function withAllocation<T>(
  locker: RequestLocker,
  requestId: string,
  allocationId: string,
  command: (
    manager: EntityManager,
    request: QuotationRequest,
    allocation: Allocation,
  ) => Promise<T>,
): Promise<T> {
  return locker.run(requestId, async (manager, request) => {
    assertCompleteRequest(request);
    const allocation = await manager
      .getRepository(Allocation)
      .findOneByOrFail({ id: allocationId });
    if (!['accepted', 'in_production'].includes(request.status)) {
      throw conflict('Đơn hàng không còn đang thực hiện.', 'ORDER_CLOSED', {
        status: request.status,
      });
    }
    return command(manager, request, allocation);
  });
}
