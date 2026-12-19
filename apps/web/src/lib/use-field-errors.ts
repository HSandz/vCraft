import { useCallback, useState } from 'react';
import { fieldAria, fieldErrorsFrom, withoutField, type FieldErrors } from './field-errors';

/**
 * Trạng thái lỗi theo trường cho form không dùng `useWrite` (đăng nhập, đăng ký nhà vườn, v.v.).
 * `setFromError` nhận lỗi của mutation, trả về `true` nếu có lỗi theo trường để form đưa tiêu điểm tới ô sai;
 * nếu không, lỗi vẫn hiện ở thông báo chung bằng `error.message`.
 */
export function useFieldErrors(alias?: (key: string) => string | undefined) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const setFromError = useCallback(
    (error: unknown): boolean => {
      const next = fieldErrorsFrom(error, alias);
      setErrors(next);
      return Object.keys(next).length > 0;
    },
    [alias],
  );
  const clear = useCallback((name?: string) => {
    setErrors((old) => {
      if (name !== undefined) return withoutField(old, name);
      return Object.keys(old).length ? {} : old;
    });
  }, []);
  return {
    errors,
    set: setErrors,
    setFromError,
    clear,
    aria: (name: string, ids: { id: string; hint?: boolean }) => fieldAria(errors, name, ids),
  };
}
