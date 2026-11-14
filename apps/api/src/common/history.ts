import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

/** Lịch sử chuyển trạng thái (QT-CH-07): ai, khi nào, từ trạng thái nào sang trạng thái nào. */
@Entity('status_history')
@Index(['entityType', 'entityId'])
export class StatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 32 })
  entityType!: string;

  @Column({ type: 'uuid' })
  entityId!: string;

  @Column({ type: 'varchar', length: 32, nullable: true })
  fromStatus!: string | null;

  @Column({ type: 'varchar', length: 32 })
  toStatus!: string;

  @Column({ type: 'uuid', nullable: true })
  actorId!: string | null;

  @Column({ type: 'text', nullable: true })
  reason!: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}

@Injectable()
export class HistoryService {
  record(
    manager: EntityManager,
    entry: {
      entityType: string;
      entityId: string;
      from: string | null;
      to: string;
      actorId?: string | null;
      reason?: string | null;
    },
  ): Promise<StatusHistory> {
    return manager.getRepository(StatusHistory).save({
      entityType: entry.entityType,
      entityId: entry.entityId,
      fromStatus: entry.from,
      toStatus: entry.to,
      actorId: entry.actorId ?? null,
      reason: entry.reason ?? null,
    });
  }

  list(manager: EntityManager, entityType: string, entityId: string): Promise<StatusHistory[]> {
    return manager
      .getRepository(StatusHistory)
      .find({ where: { entityType, entityId }, order: { createdAt: 'ASC' } });
  }
}
