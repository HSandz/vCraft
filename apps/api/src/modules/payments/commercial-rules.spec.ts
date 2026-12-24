import { describe, expect, it } from 'vitest';
import { base32, open, reveal, seal, totp } from '../auth/factor-crypto.js';
import { gatewaySignature, verifyGatewayEvent, vietQrPayload } from './gateways.js';
import { byRate, settlement, splitByWeight, wholesaleMilestones } from './money.js';

describe('Số nguyên VND và chữ ký thương mại', () => {
  it('làm tròn half-up và phân bổ chính xác từng đồng khi tách ký quỹ', () => {
    expect(byRate(5n, 3000)).toBe(2n);
    expect(byRate(9_007_199_254_740_993n, 3000)).toBe(2_702_159_776_422_298n);
    expect(wholesaleMilestones(5n, 3000)).toEqual({ deposit: 2n, balance: 3n });
    expect(wholesaleMilestones(5n, 10000)).toEqual({ deposit: 5n, balance: 0n });
    const weights = [2n, 37n, 9_007_199_254_740_993n];
    const paid = 2_702_159_776_422_310n;
    const deposits = splitByWeight(paid, weights);
    const remainders = weights.map((gross, i) => gross - deposits[i]!);
    expect(deposits.reduce((a, b) => a + b)).toBe(paid);
    expect(remainders.reduce((a, b) => a + b)).toBe(weights.reduce((a, b) => a + b) - paid);
    expect(settlement(10_000_000n, 3_000_000n, 300)).toEqual({
      refund: 3_000_000n,
      commission: 210_000n,
      net: 6_790_000n,
    });
  });

  it('TOTP theo bộ kiểm thử RFC 6238 và mã hóa gắn với tài khoản', () => {
    const secret = Buffer.from('12345678901234567890');
    expect(totp(secret, Math.floor(59 / 30))).toBe('287082');
    expect(totp(secret, Math.floor(1111111109 / 30))).toBe('081804');
    expect(base32(secret)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    const key = Buffer.alloc(32, 42);
    const encrypted = seal(key, secret, 'a');
    expect(open(key, encrypted, 'a')).toEqual(secret);
    expect(() => open(key, encrypted, 'b')).toThrow();
    const code = seal(key, Buffer.from('0427'), 'retail:1');
    expect(reveal(key, code, 'retail:1')).toBe('0427');
    expect(reveal(Buffer.alloc(32, 7), code, 'retail:1')).toBeUndefined();
  });

  it('xác thực chữ ký webhook theo nhà cung cấp, chống sửa nội dung và phát lại quá hạn', () => {
    const now = new Date('2026-11-27T00:00:00Z');
    const event = {
      amountVnd: '3000000',
      paymentRef: 'VBLOOM-TT-121',
      externalEventId: 'test-0',
      timestamp: now.getTime(),
    };
    for (const provider of ['vnpay', 'momo', 'vietqr'] as const) {
      const signature = gatewaySignature(provider, event, 'test-key');
      expect(signature.length).toBe(provider === 'vnpay' ? 128 : 64);
      expect(verifyGatewayEvent(provider, event, signature, 'test-key', now)).toBe(true);
      expect(
        verifyGatewayEvent(
          provider,
          { ...event, amountVnd: '3000001' },
          signature,
          'test-key',
          now,
        ),
      ).toBe(false);
      expect(
        verifyGatewayEvent(
          provider,
          event,
          signature,
          'test-key',
          new Date(now.getTime() + 300001),
        ),
      ).toBe(false);
    }
    expect(vietQrPayload('970436', '0010010010', '3000000', 'VBLOOM-123')).toMatch(
      /^00020101021238.*A000000727.*5303704540730000005802VN.*VBLOOM-1236304[A-F0-9]{4}$/,
    );
  });
});
