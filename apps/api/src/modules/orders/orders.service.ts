import { Injectable } from '@nestjs/common';
import { OrderAcceptanceService } from './order-acceptance.service.js';
import { AllocationProgressService } from './allocation-progress.service.js';
import { OrderCancellationService } from './order-cancellation.service.js';
import { OrderQueryService } from './order-query.service.js';
import { ArtisanWorkService } from './artisan-work.service.js';

/**
 * Cửa vào của nghiệp vụ đơn hàng cho controller và seed. Không chứa logic: mỗi phương thức chuyển cho dịch vụ đúng
 * nhóm use case.
 *
 * - `OrderAcceptanceService`: khách chốt đơn (chấp nhận chào giá, tự chia, chấp nhận phương án).
 * - `AllocationProgressService`: nhà vườn thực hiện phần việc, giao hàng, khách xác nhận nhận.
 * - `OrderCancellationService`: BQL hủy đơn hoặc một phần.
 * - `OrderQueryService` và `ArtisanWorkService`: đọc danh sách, chi tiết và "Việc cần làm".
 */
@Injectable()
export class OrdersService {
  constructor(
    private readonly acceptance: OrderAcceptanceService,
    private readonly progress: AllocationProgressService,
    private readonly cancellation: OrderCancellationService,
    private readonly queries: OrderQueryService,
    private readonly work: ArtisanWorkService,
  ) {}

  acceptBid(...args: Parameters<OrderAcceptanceService['acceptBid']>) {
    return this.acceptance.acceptBid(...args);
  }

  acceptSplit(...args: Parameters<OrderAcceptanceService['acceptSplit']>) {
    return this.acceptance.acceptSplit(...args);
  }

  acceptPlan(...args: Parameters<OrderAcceptanceService['acceptPlan']>) {
    return this.acceptance.acceptPlan(...args);
  }

  startAllocation(...args: Parameters<AllocationProgressService['startAllocation']>) {
    return this.progress.startAllocation(...args);
  }

  addProgress(...args: Parameters<AllocationProgressService['addProgress']>) {
    return this.progress.addProgress(...args);
  }

  linkBatches(...args: Parameters<AllocationProgressService['linkBatches']>) {
    return this.progress.linkBatches(...args);
  }

  deliver(...args: Parameters<AllocationProgressService['deliver']>) {
    return this.progress.deliver(...args);
  }

  confirmReceived(...args: Parameters<AllocationProgressService['confirmReceived']>) {
    return this.progress.confirmReceived(...args);
  }

  cancelOrder(...args: Parameters<OrderCancellationService['cancelOrder']>) {
    return this.cancellation.cancelOrder(...args);
  }

  cancelAllocation(...args: Parameters<OrderCancellationService['cancelAllocation']>) {
    return this.cancellation.cancelAllocation(...args);
  }

  list(...args: Parameters<OrderQueryService['list']>) {
    return this.queries.list(...args);
  }

  orderDetail(...args: Parameters<OrderQueryService['orderDetail']>) {
    return this.queries.orderDetail(...args);
  }

  allocationForArtisan(...args: Parameters<OrderQueryService['allocationForArtisan']>) {
    return this.queries.allocationForArtisan(...args);
  }

  artisanWork(...args: Parameters<ArtisanWorkService['artisanWork']>) {
    return this.work.artisanWork(...args);
  }
}
