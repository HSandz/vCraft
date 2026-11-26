import pg from 'pg';
import type { DataSourceOptions } from 'typeorm';
import { entities } from './entities.js';
import { InitializeEnvironment1794614400000 } from './migrations/1794614400000-initialize-environment.js';
import { BusinessSchema1794700000000 } from './migrations/1794700000000-business-schema.js';

import { IncompleteQuotationDrafts1794786400000 } from './migrations/1794786400000-incomplete-quotation-drafts.js';
import { OrderComplaints1794872800000 } from './migrations/1794872800000-order-complaints.js';
import { BidDeadlineExtension1794959200000 } from './migrations/1794959200000-bid-deadline-extension.js';
import { VillageLandmarks1795045600000 } from './migrations/1795045600000-village-landmarks.js';
import { OrderReallocations1795132000000 } from './migrations/1795132000000-order-reallocations.js';
import { PasswordReset1795218400000 } from './migrations/1795218400000-password-reset.js';
import { WidenOrderValuationBigint1795304800000 } from './migrations/1795304800000-widen-order-valuation-bigint.js';

// Cột `timestamp` không mang múi giờ và luôn là UTC (KT-09). Đọc/ghi Date phải theo UTC
// bất kể múi giờ của tiến trình, nếu không thời điểm lệch theo máy chạy.
pg.defaults.parseInputDatesAsUTC = true;
pg.types.setTypeParser(1114, (value: string) => new Date(`${value.replace(' ', 'T')}Z`));

export function databaseOptions(url: string): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities,
    migrations: [
      InitializeEnvironment1794614400000,
      BusinessSchema1794700000000,
      IncompleteQuotationDrafts1794786400000,
      OrderComplaints1794872800000,
      BidDeadlineExtension1794959200000,
      VillageLandmarks1795045600000,
      OrderReallocations1795132000000,
      PasswordReset1795218400000,
      WidenOrderValuationBigint1795304800000,
    ],
    synchronize: false,
    migrationsRun: false,
    migrationsTransactionMode: 'all',
    logging: false,
    extra: { options: '-c timezone=UTC', connectionTimeoutMillis: 5000 },
  };
}
