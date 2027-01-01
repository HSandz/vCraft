import { describe, expect, it } from 'vitest';
import { buyerInitials, normalizeReviewQuote } from './review-carousel';

describe('review-carousel helpers', () => {
  it('loại dấu ngoặc kép thừa ở hai đầu nhận xét nhưng giữ nội dung bên trong', () => {
    expect(normalizeReviewQuote('  "Hoa rất tươi, giao đúng giờ."  ')).toBe(
      'Hoa rất tươi, giao đúng giờ.',
    );
    expect(normalizeReviewQuote('“Cánh dày và bền màu”')).toBe('Cánh dày và bền màu');
    expect(normalizeReviewQuote('Bó hoa "đẹp như ảnh" ở vườn')).toBe('Bó hoa "đẹp như ảnh" ở vườn');
  });

  it('tạo chữ cái đại diện từ họ tên tiếng Việt', () => {
    expect(buyerInitials('Nguyễn Minh Anh')).toBe('NA');
    expect(buyerInitials('Lê Minh Ngọc')).toBe('LN');
    expect(buyerInitials('Đào')).toBe('ĐÀ');
    expect(buyerInitials('   ')).toBe('K');
  });
});
