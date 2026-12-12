import { normalizePhone } from '../../lib/format';

export const PASSWORD_RULE = /^(?=.*[A-Za-zÀ-ỹ])(?=.*\d).{8,128}$/;

export function maskEmail(rawEmail: string): string {
  const email = rawEmail.trim().toLowerCase();
  const at = email.indexOf('@');
  if (at <= 0) return email;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  return `${local[0]}•••@${domain}`;
}

export function checkPasswordRules(password: string, confirm: string) {
  return {
    length: password.length >= 8 && password.length <= 128,
    hasLetter: /[A-Za-zÀ-ỹ]/.test(password),
    hasNumber: /\d/.test(password),
    matches: password.length > 0 && password === confirm,
  };
}

export function validateAuth(values: Record<string, string>, mode: string) {
  const errors: Record<string, string[]> = {};
  const check = (key: string, valid: boolean, message: string) => {
    if (!valid) errors[key] = [message];
  };
  check('email', /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email ?? ''), 'Nhập email hợp lệ.');
  check(
    'password',
    mode === 'login' ? Boolean(values.password) : PASSWORD_RULE.test(values.password ?? ''),
    'Mật khẩu từ 8–128 ký tự, có chữ và số.',
  );
  if (mode !== 'login') {
    check(
      'fullName',
      (values.fullName?.trim().length ?? 0) >= 2 && (values.fullName?.length ?? 0) <= 120,
      'Họ tên từ 2–120 ký tự.',
    );
    check(
      'privacyConsent',
      values.privacyConsent === 'true',
      'Vui lòng đồng ý chính sách bảo vệ dữ liệu cá nhân.',
    );
  }
  return errors;
}

/** Hồ sơ mở nhà vườn của thành viên đã đăng nhập (không có trường tài khoản). */
export function validateFarmApply(values: Record<string, string>, files: File[]) {
  const errors: Record<string, string[]> = {};
  const check = (key: string, valid: boolean, message: string) => {
    if (!valid) errors[key] = [message];
  };
  check(
    'ownerName',
    (values.ownerName?.trim().length ?? 0) >= 2 && (values.ownerName?.length ?? 0) <= 120,
    'Họ tên từ 2–120 ký tự.',
  );
  check(
    'phone',
    /^0[35789]\d{8}$/.test(normalizePhone(values.phone ?? '')),
    'Nhập số điện thoại Việt Nam gồm 10 chữ số.',
  );
  check(
    'name',
    (values.name?.trim().length ?? 0) >= 3 && (values.name?.length ?? 0) <= 80,
    'Tên nhà vườn từ 3–80 ký tự.',
  );
  check(
    'address',
    (values.address?.trim().length ?? 0) >= 5 && (values.address?.length ?? 0) <= 255,
    'Địa chỉ từ 5–255 ký tự.',
  );
  check('mainCategoryId', Boolean(values.mainCategoryId), 'Chọn loại hoa chính.');
  check('images', files.length >= 1 && files.length <= 5, 'Chọn từ 1–5 ảnh minh chứng.');
  return errors;
}
