import type { DataSourceOptions } from 'typeorm';
import { ApplicationMetadata } from './metadata.entity.js';
import { InitializeEnvironment1794614400000 } from './migrations/1794614400000-initialize-environment.js';

export function databaseOptions(url: string): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities: [ApplicationMetadata],
    migrations: [InitializeEnvironment1794614400000],
    synchronize: false,
    migrationsRun: false,
    migrationsTransactionMode: 'all',
    logging: false,
    extra: { options: '-c timezone=UTC', connectionTimeoutMillis: 5000 },
  };
}
