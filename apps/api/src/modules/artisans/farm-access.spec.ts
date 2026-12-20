import { describe, expect, it } from 'vitest';
import {
  farmTradingIneligibleReason,
  isFarmTradingEligible,
  tradingFarmSql,
} from './farm-access.js';

const validFarm = {
  status: 'active' as const,
  publicReady: true,
  bankCode: 'VCB',
  bankAccountNumber: '0123456789',
  bankAccountHolder: 'NGUYEN VAN A',
};

describe('farm trading eligibility (BR-FARM-01)', () => {
  it('accepts an active public farm with approved bank details', () => {
    expect(isFarmTradingEligible(validFarm)).toBe(true);
    expect(farmTradingIneligibleReason(validFarm)).toBeNull();
  });

  it('rejects a farm missing bank details with a clear reason', () => {
    const farm = { ...validFarm, bankAccountNumber: '   ' };
    expect(isFarmTradingEligible(farm)).toBe(false);
    expect(farmTradingIneligibleReason(farm)).toContain('tài khoản ngân hàng');
  });

  it('rejects a farm that is not publicReady', () => {
    const farm = { ...validFarm, publicReady: false };
    expect(isFarmTradingEligible(farm)).toBe(false);
    expect(farmTradingIneligibleReason(farm)).toContain('hồ sơ công khai');
  });

  it('rejects an inactive farm or inactive owner account', () => {
    expect(isFarmTradingEligible({ ...validFarm, status: 'suspended' })).toBe(false);
    expect(isFarmTradingEligible(validFarm, 'suspended')).toBe(false);
    expect(farmTradingIneligibleReason(validFarm, 'suspended')).toContain('tạm ngưng');
  });

  it('builds SQL predicate covering active owner/farm, publicReady and bank fields', () => {
    const sql = tradingFarmSql('f', 'a');
    expect(sql).toContain("f.status = 'active'");
    expect(sql).toContain("a.status = 'active'");
    expect(sql).toContain('f.publicReady = true');
    expect(sql).toContain('f.bankCode');
    expect(sql).toContain('f.bankAccountNumber');
    expect(sql).toContain('f.bankAccountHolder');
  });
});
