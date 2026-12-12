import { readFile } from 'node:fs/promises';
import { expect, type APIRequestContext } from '@playwright/test';
import { verifyBuyer } from './verification';

const csrf = { 'X-vCraft-Request': '1' };

/** Ảnh minh chứng mẫu dùng khi nộp hồ sơ mở nhà vườn. */
export const proofImage = () => readFile('apps/api/seed-assets/photos/f61103982.jpg');

/**
 * Đăng ký thành viên bằng API như form /dang-ky (họ tên, email, mật khẩu, đồng ý chính sách).
 * Phiên đăng nhập được giữ trên `request`; `phone` tùy chọn.
 */
export async function registerMember(
  request: APIRequestContext,
  account: { email: string; password: string; fullName?: string; phone?: string },
) {
  const response = await request.post('/api/auth/register', {
    headers: csrf,
    data: {
      email: account.email,
      password: account.password,
      fullName: account.fullName ?? 'Thành viên thử nghiệm',
      privacyConsent: true,
      ...(account.phone ? { phone: account.phone } : {}),
    },
  });
  expect(response.status(), await response.text()).toBe(201);
}

/**
 * Thành viên mới mở nhà vườn: đăng ký, xác minh email qua Mailpit, rồi nộp hồ sơ (POST /api/artisans/apply).
 * Nhà vườn ở trạng thái chờ duyệt; trả về phản hồi của lần nộp hồ sơ.
 */
export async function applyFarm(
  request: APIRequestContext,
  farm: {
    email: string;
    password: string;
    ownerName: string;
    phone: string;
    name: string;
    address: string;
    mainCategoryId: string;
    photo?: Buffer;
  },
) {
  await registerMember(request, {
    email: farm.email,
    password: farm.password,
    fullName: farm.ownerName,
  });
  await verifyBuyer(request, farm.email);
  const response = await request.post('/api/artisans/apply', {
    headers: csrf,
    multipart: {
      ownerName: farm.ownerName,
      phone: farm.phone,
      name: farm.name,
      address: farm.address,
      mainCategoryId: farm.mainCategoryId,
      files: {
        name: 'minh-chung.jpg',
        mimeType: 'image/jpeg',
        buffer: farm.photo ?? (await proofImage()),
      },
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return response;
}
