import { Injectable } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { NotificationOutbox } from '../modules/notifications/outbox.entities.js';
import { EscrowLedgerEntry, FarmWallet } from '../modules/payments/payments.entities.js';

const DURATION_BUCKETS = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5] as const;
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export function normalizeRoutePath(rawPath: string): string {
  const pathOnly = rawPath.split('?')[0] || '/';
  return pathOnly
    .replace(UUID_RE, ':id')
    .replace(/\/(DH|BL|TTV)-[A-Za-z0-9-]+/g, '/:code')
    .replace(/\/\d+(?=\/|$)/g, '/:num');
}

function escapePromLabel(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

@Injectable()
export class ObservabilityService {
  private readonly httpCounts = new Map<string, number>();
  private readonly durationBuckets = new Map<string, number[]>();
  private readonly durationSum = new Map<string, number>();
  private readonly durationCount = new Map<string, number>();
  private readonly jobFailures = new Map<string, number>();

  recordHttp(method: string, path: string, status: number, durationSec: number): void {
    const route = normalizeRoutePath(path);
    const upperMethod = method.toUpperCase();
    const countKey = `${upperMethod}|${route}|${status}`;
    this.httpCounts.set(countKey, (this.httpCounts.get(countKey) ?? 0) + 1);

    const histKey = `${upperMethod}|${route}`;
    let buckets = this.durationBuckets.get(histKey);
    if (!buckets) {
      buckets = new Array<number>(DURATION_BUCKETS.length).fill(0);
      this.durationBuckets.set(histKey, buckets);
    }
    for (let i = 0; i < DURATION_BUCKETS.length; i++) {
      if (durationSec <= DURATION_BUCKETS[i]!) {
        buckets[i]! += 1;
      }
    }
    this.durationSum.set(histKey, (this.durationSum.get(histKey) ?? 0) + durationSec);
    this.durationCount.set(histKey, (this.durationCount.get(histKey) ?? 0) + 1);
  }

  recordJobFailure(job: string): void {
    this.jobFailures.set(job, (this.jobFailures.get(job) ?? 0) + 1);
  }

  async renderPrometheus(db: DataSource): Promise<string> {
    const groupKey = (alias: string) =>
      `COALESCE(${alias}.allocationId, ${alias}.retailOrderId, ${alias}.tourBookingId)`;
    const [outboxCount, walletRow, ledgerRow] = await Promise.all([
      db.getRepository(NotificationOutbox).countBy({ status: 'pending' }),
      db
        .getRepository(FarmWallet)
        .createQueryBuilder('w')
        .select('COALESCE(SUM(w.pendingEscrowVnd), 0)', 'total')
        .getRawOne<{ total: string }>(),
      // Số dư mới nhất của mỗi nhóm bút toán (phần phân bổ, đơn lẻ hoặc đặt tour): dòng có `sequence` lớn nhất.
      db
        .getRepository(EscrowLedgerEntry)
        .createQueryBuilder('l')
        .select('COALESCE(SUM(l.balanceAfterVnd), 0)', 'total')
        .where((qb) => {
          const latest = qb
            .subQuery()
            .select('MAX(l2.sequence)')
            .from(EscrowLedgerEntry, 'l2')
            .where(`${groupKey('l2')} = ${groupKey('l')}`)
            .getQuery();
          return `l.sequence = ${latest}`;
        })
        .getRawOne<{ total: string }>(),
    ]);
    const outboxRow = { cnt: outboxCount };

    const walletPending = BigInt(walletRow?.total ?? '0');
    const ledgerPending = BigInt(ledgerRow?.total ?? '0');
    const mismatch =
      walletPending >= ledgerPending
        ? walletPending - ledgerPending
        : ledgerPending - walletPending;

    const lines: string[] = [
      '# HELP vbloom_http_requests_total Total HTTP requests handled by vBloom API.',
      '# TYPE vbloom_http_requests_total counter',
    ];
    for (const [key, count] of this.httpCounts.entries()) {
      const [method, route, status] = key.split('|');
      lines.push(
        `vbloom_http_requests_total{method="${escapePromLabel(method!)}",route="${escapePromLabel(route!)}",status="${escapePromLabel(status!)}"} ${count}`,
      );
    }

    lines.push(
      '# HELP vbloom_http_request_duration_seconds HTTP request duration histogram in seconds.',
      '# TYPE vbloom_http_request_duration_seconds histogram',
    );
    for (const [key, buckets] of this.durationBuckets.entries()) {
      const [method, route] = key.split('|');
      const base = `method="${escapePromLabel(method!)}",route="${escapePromLabel(route!)}"`;
      for (let i = 0; i < DURATION_BUCKETS.length; i++) {
        lines.push(
          `vbloom_http_request_duration_seconds_bucket{${base},le="${DURATION_BUCKETS[i]}"} ${buckets[i]}`,
        );
      }
      const totalCount = this.durationCount.get(key) ?? 0;
      lines.push(`vbloom_http_request_duration_seconds_bucket{${base},le="+Inf"} ${totalCount}`);
      lines.push(
        `vbloom_http_request_duration_seconds_sum{${base}} ${(this.durationSum.get(key) ?? 0).toFixed(6)}`,
      );
      lines.push(`vbloom_http_request_duration_seconds_count{${base}} ${totalCount}`);
    }

    lines.push(
      '# HELP vbloom_background_job_failures_total Failed background sweep iterations by job.',
      '# TYPE vbloom_background_job_failures_total counter',
    );
    for (const [job, count] of this.jobFailures.entries()) {
      lines.push(`vbloom_background_job_failures_total{job="${escapePromLabel(job)}"} ${count}`);
    }

    lines.push(
      '# HELP vbloom_outbox_pending_total Pending transactional notification outbox items.',
      '# TYPE vbloom_outbox_pending_total gauge',
      `vbloom_outbox_pending_total ${outboxRow.cnt}`,
      '# HELP vbloom_escrow_balance_mismatch Absolute VND difference between farm_wallets.pendingEscrowVnd and active escrow_ledger balances.',
      '# TYPE vbloom_escrow_balance_mismatch gauge',
      `vbloom_escrow_balance_mismatch ${mismatch.toString()}`,
    );

    return `${lines.join('\n')}\n`;
  }
}
