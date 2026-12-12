import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import type { Account } from './account.entity.js';

type SuspendHandler = (manager: EntityManager, account: Account, reason: string) => Promise<void>;
type FarmSuspendHandler = (
  manager: EntityManager,
  profile: ArtisanProfile,
  reason: string,
) => Promise<void>;

/**
 * Mẫu Observer: module khác đăng ký phản ứng khi tài khoản bị tạm khóa, ví dụ khách mua bị khóa thì
 * yêu cầu đang mở bị hủy (SRS 7.5), mà `auth` không phải biết về báo giá.
 */
@Injectable()
export class AccountEvents {
  private readonly suspendHandlers: SuspendHandler[] = [];

  private readonly farmSuspendHandlers: FarmSuspendHandler[] = [];

  onSuspended(handler: SuspendHandler): void {
    this.suspendHandlers.push(handler);
  }

  async emitSuspended(manager: EntityManager, account: Account, reason: string): Promise<void> {
    for (const handler of this.suspendHandlers) await handler(manager, account, reason);
  }

  /** Nhà vườn bị BQL tạm ngưng (chủ vẫn đăng nhập): báo giá cho hết hiệu lực chào giá đang nộp. */
  onFarmSuspended(handler: FarmSuspendHandler): void {
    this.farmSuspendHandlers.push(handler);
  }

  async emitFarmSuspended(
    manager: EntityManager,
    profile: ArtisanProfile,
    reason: string,
  ): Promise<void> {
    for (const handler of this.farmSuspendHandlers) await handler(manager, profile, reason);
  }
}
