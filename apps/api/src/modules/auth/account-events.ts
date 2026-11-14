import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { Account } from './account.entity.js';

type SuspendHandler = (manager: EntityManager, account: Account, reason: string) => Promise<void>;

/**
 * Mẫu Observer: module khác đăng ký phản ứng khi tài khoản bị tạm khóa, ví dụ khách mua bị khóa thì
 * yêu cầu đang mở bị hủy (SRS 7.5), mà `auth` không phải biết về báo giá.
 */
@Injectable()
export class AccountEvents {
  private readonly suspendHandlers: SuspendHandler[] = [];

  onSuspended(handler: SuspendHandler): void {
    this.suspendHandlers.push(handler);
  }

  async emitSuspended(manager: EntityManager, account: Account, reason: string): Promise<void> {
    for (const handler of this.suspendHandlers) await handler(manager, account, reason);
  }
}
