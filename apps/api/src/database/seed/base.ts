import type { DataSource } from 'typeorm';
import { Account } from '../../modules/auth/account.entity.js';
import { hashPassword } from '../../modules/auth/password.js';
import { FlowerCategory } from '../../modules/catalog/catalog.entities.js';
import { slugify } from '../../modules/artisans/profile-rules.js';

/** Danh sách phân loại hoa khởi tạo (SRS 7.3, QĐ-15). */
export const CATEGORY_NAMES = [
  'Hoa cúc',
  'Hoa hồng',
  'Hoa ly',
  'Hoa đồng tiền',
  'Thược dược',
  'Cát tường',
  'Lay ơn',
  'Cúc họa mi',
  'Violet',
  'Loa kèn',
  'Hoa khác',
];

/**
 * Dữ liệu khởi tạo bắt buộc để hệ thống dùng được: tài khoản BQL (QT-TK-07, không tự đăng ký được)
 * và phân loại hoa. Chạy lại không tạo dữ liệu trùng.
 */
export async function seedBase(
  dataSource: DataSource,
  admin: { email: string; password: string; fullName?: string },
): Promise<{ adminCreated: boolean; categoriesCreated: number }> {
  const accounts = dataSource.getRepository(Account);
  const email = admin.email.trim().toLowerCase();
  let adminCreated = false;
  if (!(await accounts.existsBy({ email }))) {
    await accounts.save(
      accounts.create({
        email,
        emailVerifiedAt: new Date(),
        passwordHash: await hashPassword(admin.password),
        role: 'admin',
        status: 'active',
        fullName: admin.fullName ?? 'Ban quản lý làng hoa Tây Tựu',
        phone: '0900000000',
        organization: 'Ban quản lý làng hoa Tây Tựu',
      }),
    );
    adminCreated = true;
  }
  const categories = dataSource.getRepository(FlowerCategory);
  let categoriesCreated = 0;
  for (const [index, name] of CATEGORY_NAMES.entries()) {
    const slug = slugify(name);
    if (!(await categories.existsBy({ slug }))) {
      await categories.save(categories.create({ slug, name, position: index + 1 }));
      categoriesCreated++;
    }
  }
  return { adminCreated, categoriesCreated };
}
