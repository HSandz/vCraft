import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { PasswordField, TextField } from '../../components/controls';
import { ActionLink, Button, ErrorState, Field, Loading } from '../../components/ui';
import { apiFetch, ApiError } from '../../lib/api';
import { sessionKey } from './api';
import { AuthFrame } from './pages';
import styles from './pages.module.css';

const PASSWORD_RULE = /^(?=.*[A-Za-zÀ-ỹ])(?=.*\d).{8,128}$/;

/**
 * Quên mật khẩu (QT-TK-08). Form email chỉ hiện khi máy chủ báo đã cấu hình gửi email
 * (`GET /api/auth/password-reset/status`); nếu chưa, trang chỉ hướng dẫn nhờ BQL cấp mật khẩu tạm như trước.
 */
export function ForgotPasswordPage() {
  const status = useQuery({
    queryKey: ['password-reset-status'],
    queryFn: ({ signal }) =>
      apiFetch<{ emailEnabled: boolean }>('/api/auth/password-reset/status', { signal }),
  });
  return (
    <AuthFrame>
      <title>Quên mật khẩu · vBloom</title>
      <h1>Quên mật khẩu?</h1>
      {status.isPending ? (
        <Loading label="Đang kiểm tra…" />
      ) : status.isError ? (
        <ErrorState error={status.error} retry={() => void status.refetch()} />
      ) : status.data.emailEnabled ? (
        <RequestForm />
      ) : (
        <div role="status">
          <p>
            Hệ thống chưa gửi được email đặt lại mật khẩu. Hãy liên hệ Ban quản lý làng hoa Tây Tựu
            để được cấp mật khẩu tạm thời.
          </p>
          <p>
            Sau khi đăng nhập bằng mật khẩu tạm, bạn nên đổi sang mật khẩu của riêng mình ở trang
            Tài khoản.
          </p>
        </div>
      )}
      <div className={styles.switches}>
        <Link to="/dang-nhap">Quay lại đăng nhập</Link>
      </div>
    </AuthFrame>
  );
}

function RequestForm() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string[]>();
  const send = useMutation({
    mutationFn: () =>
      apiFetch<{ message: string }>('/api/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      }),
    onError: (e) => {
      if (e instanceof ApiError && e.details.fields?.email) setError(e.details.fields.email);
    },
  });
  if (send.isSuccess) {
    return (
      <div role="status">
        <h2>Hãy kiểm tra hộp thư của bạn</h2>
        <p>{send.data.message}</p>
        <p>
          Chưa thấy thư sau vài phút? Xem thư mục thư rác, hoặc thử lại với đúng email đã đăng ký.
        </p>
      </div>
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(['Nhập email hợp lệ.']);
      return;
    }
    setError(undefined);
    send.mutate();
  };
  return (
    <form noValidate onSubmit={submit}>
      <p>Nhập email đăng ký tài khoản. Chúng tôi gửi liên kết để bạn chọn mật khẩu mới.</p>
      <Field name="email" label="Email" error={error}>
        <TextField
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          maxLength={254}
          required
          value={email}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'email-error' : undefined}
          onChange={(event) => {
            setEmail(event.target.value);
            setError(undefined);
          }}
        />
      </Field>
      {send.isError && !error && (
        <p className={styles.error} role="alert">
          {send.error.message}
        </p>
      )}
      <Button type="submit" disabled={send.isPending}>
        {send.isPending ? 'Đang gửi…' : 'Gửi liên kết đặt lại'}
      </Button>
    </form>
  );
}

/**
 * Trang đặt mật khẩu mới từ liên kết trong thư. Mã nằm trong `?token=`; trang đọc mã rồi xóa khỏi thanh địa chỉ
 * ngay, để mã không nằm lại trong lịch sử hay bị chép cùng địa chỉ trang.
 */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [token] = useState(() => params.get('token') ?? '');
  useEffect(() => {
    if (params.has('token')) navigate('/dat-lai-mat-khau', { replace: true });
  }, [params, navigate]);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const reset = useMutation({
    mutationFn: (newPassword: string) =>
      apiFetch('/api/auth/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword }),
      }),
    // Mọi phiên cũ đã bị đóng ở máy chủ; bỏ phiên đang nhớ để header không còn hiện đã đăng nhập.
    onSuccess: () => void client.invalidateQueries({ queryKey: sessionKey }),
    onError: (e) => {
      if (e instanceof ApiError && e.details.fields) setErrors(e.details.fields);
    },
  });
  const invalidLink =
    !token ||
    (reset.error instanceof ApiError && reset.error.details.code === 'RESET_TOKEN_INVALID');
  return (
    <AuthFrame>
      <title>Đặt mật khẩu mới · vBloom</title>
      <h1>Đặt mật khẩu mới</h1>
      {reset.isSuccess ? (
        <div role="status">
          <h2>Đã đặt lại mật khẩu</h2>
          <p>Mọi phiên đăng nhập cũ đã được đóng. Hãy đăng nhập bằng mật khẩu mới.</p>
          <ActionLink to="/dang-nhap">Đăng nhập</ActionLink>
        </div>
      ) : invalidLink ? (
        <div role="alert">
          <p>
            {token
              ? (reset.error?.message ?? '')
              : 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Hãy yêu cầu liên kết mới.'}
          </p>
          <ActionLink to="/quen-mat-khau">Yêu cầu liên kết mới</ActionLink>
        </div>
      ) : (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const password = String(data.get('newPassword') ?? '');
            const found: Record<string, string[]> = {};
            if (!PASSWORD_RULE.test(password))
              found.newPassword = ['Từ 8–128 ký tự, có chữ và số.'];
            if (password !== String(data.get('confirm') ?? '')) {
              found.confirm = ['Hai mật khẩu chưa giống nhau.'];
            }
            setErrors(found);
            if (!Object.keys(found).length) reset.mutate(password);
          }}
        >
          <p>Chọn mật khẩu mới cho tài khoản của bạn. Liên kết chỉ dùng được một lần.</p>
          <Field
            name="newPassword"
            label="Mật khẩu mới"
            hint="Từ 8–128 ký tự, có chữ và số."
            error={errors.newPassword}
          >
            <PasswordField
              id="newPassword"
              name="newPassword"
              autoComplete="new-password"
              maxLength={128}
              required
              aria-invalid={Boolean(errors.newPassword)}
              aria-describedby={
                [
                  errors.newPassword ? undefined : 'newPassword-hint',
                  errors.newPassword && 'newPassword-error',
                ]
                  .filter(Boolean)
                  .join(' ') || undefined
              }
            />
          </Field>
          <Field name="confirm" label="Nhập lại mật khẩu mới" error={errors.confirm}>
            <PasswordField
              id="confirm"
              name="confirm"
              autoComplete="new-password"
              maxLength={128}
              required
              aria-invalid={Boolean(errors.confirm)}
              aria-describedby={errors.confirm ? 'confirm-error' : undefined}
            />
          </Field>
          {reset.isError && !Object.keys(errors).length && (
            <p className={styles.error} role="alert">
              {reset.error.message}
            </p>
          )}
          <Button type="submit" disabled={reset.isPending}>
            {reset.isPending ? 'Đang lưu…' : 'Đặt mật khẩu mới'}
          </Button>
        </form>
      )}
    </AuthFrame>
  );
}
