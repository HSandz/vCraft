import { expect, it } from 'vitest';
import { canEditMessage } from './messaging.service.js';

it('chặn chỉnh sửa ngay sau năm phút kể từ lúc gửi', () => {
  const sent = new Date('2026-11-27T00:00:00Z');
  expect(canEditMessage(sent, new Date(sent.getTime() + 300000))).toBe(true);
  expect(canEditMessage(sent, new Date(sent.getTime() + 300001))).toBe(false);
});
