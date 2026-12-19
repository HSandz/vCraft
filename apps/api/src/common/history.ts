import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Account } from '../modules/auth/account.entity.js';

/** Lịch sử chuyển trạng thái (QT-CH-07): ai, khi nào, từ trạng thái nào sang trạng thái nào. */
@Entity('status_history')
@Index('IDX_813927bd540397fcabb9552033', ['entityType', 'entityId'])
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

  @Column({ type: 'varchar', length: 16, nullable: true })
  actorRole!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadataJson!: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}

@Injectable()
export class HistoryService {
  async record(
    manager: EntityManager,
    entry: {
      entityType: string;
      entityId: string;
      from: string | null;
      to: string;
      actorId?: string | null;
      reason?: string | null;
      actorRole?: string | null;
      metadata?: Record<string, unknown>;
    },
  ): Promise<StatusHistory> {
    return manager.getRepository(StatusHistory).save({
      entityType: entry.entityType,
      entityId: entry.entityId,
      fromStatus: entry.from,
      toStatus: entry.to,
      actorId: entry.actorId ?? null,
      reason: entry.reason ?? null,
      actorRole:
        entry.actorRole ??
        (entry.actorId
          ? ((
              await manager
                .getRepository(Account)
                .findOne({ where: { id: entry.actorId }, select: { id: true, role: true } })
            )?.role ?? null)
          : null),
      metadataJson: entry.metadata ?? null,
    });
  }

  list(manager: EntityManager, entityType: string, entityId: string): Promise<StatusHistory[]> {
    return manager
      .getRepository(StatusHistory)
      .find({ where: { entityType, entityId }, order: { createdAt: 'ASC' } });
  }
}
