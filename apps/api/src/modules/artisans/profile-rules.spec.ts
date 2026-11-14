import { describe, expect, it } from 'vitest';
import type { ArtisanProfile } from './artisan-profile.entity.js';
import { isOutsideVillage, missingPublicFields, slugify } from './profile-rules.js';
import { normalizePhone } from '../../common/dto.js';
import { addDays, isCalendarDate, vnDate, vnEndOfDay } from '../../common/dates.js';

const profile = {
  name: 'Vườn cúc',
  story: 'x'.repeat(120),
  mainCategoryId: 'c',
  address: 'Tây Tựu',
  lat: 21.07,
  lng: 105.73,
} as ArtisanProfile;

describe('điều kiện công khai hồ sơ nhà vườn (QT-HS-01)', () => {
  it('đủ điều kiện thì không thiếu mục nào; thiếu ảnh, câu chuyện, vị trí thì nêu đúng mục', () => {
    expect(missingPublicFields({ profile, hasAvatar: true, gardenPhotos: 1 })).toEqual([]);
    const missing = missingPublicFields({
      profile: { ...profile, story: 'ngắn', lat: null } as ArtisanProfile,
      hasAvatar: false,
      gardenPhotos: 0,
    });
    expect(missing).toEqual(
      expect.arrayContaining(['Ảnh đại diện', 'Ít nhất 1 ảnh vườn', 'Vị trí trên bản đồ']),
    );
    expect(missing.some((m) => m.startsWith('Câu chuyện'))).toBe(true);
  });

  it('định danh URL không dấu và khu vực làng hoa', () => {
    expect(slugify('Vườn cúc Ông Lâm Đặng')).toBe('vuon-cuc-ong-lam-dang');
    expect(isOutsideVillage(21.07, 105.73)).toBe(false);
    expect(isOutsideVillage(21.03, 105.85)).toBe(true);
  });
});

describe('chuẩn hóa và ngày giờ Việt Nam (KT-09)', () => {
  it('số điện thoại về một dạng', () => {
    expect(normalizePhone('+84 912 345 678')).toBe('0912345678');
    expect(normalizePhone('0912-345-678')).toBe('0912345678');
  });

  it('ngày lịch theo UTC+7 và hết ngày 23:59:59', () => {
    expect(vnDate(new Date('2026-11-14T17:30:00Z'))).toBe('2026-11-15');
    expect(vnEndOfDay('2026-11-14').toISOString()).toBe('2026-11-14T16:59:59.999Z');
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(isCalendarDate('2026-02-30')).toBe(false);
    expect(isCalendarDate('2026-02-28')).toBe(true);
  });
});
