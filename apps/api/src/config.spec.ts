import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('Cấu hình môi trường', () => {
  it('từ chối thiếu CSDL, sai driver và port ngoài phạm vi', () => {
    expect(() => loadConfig({})).toThrow('DATABASE_URL');
    expect(() => loadConfig({ DATABASE_URL: 'https://example.test/db' })).toThrow('PostgreSQL');
    expect(() => loadConfig({ DATABASE_URL: 'postgres://localhost/db', PORT: '65536' })).toThrow(
      'PORT',
    );
  });
});
