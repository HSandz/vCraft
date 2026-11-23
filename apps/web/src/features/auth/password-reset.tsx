import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { PasswordField, TextField } from '../../components/controls';
import { ActionLink, Button, ErrorState, Field, Loading, Notice } from '../../components/ui';
import { Icon } from '../../components/icons';
import { apiFetch, ApiError } from '../../lib/api';
import { sessionKey } from './api';
import { AuthCard } from './pages';
import { checkPasswordRules, maskEmail, PASSWORD_RULE } from './validation';
import styles from './pages.module.css';

const RESET_EMAIL_STORAGE_KEY = 'vbloom:reset-email';

function readStoredResetEmail(): string {
  try {
    return window.sessionStorage.getItem(RESET_EMAIL_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function writeStoredResetEmail(email: string): void {
  try {
    if (email) window.sessionStorage.setItem(RESET_EMAIL_STORAGE_KEY, email);
    else window.sessionStorage.removeItem(RESET_EMAIL_STORAGE_KEY);
  } catch {
    // Trình duyệt chặn sessionStorage trong chế độ riêng tư: giữ nguyên hoạt động không báo lỗi.
  }
}

/**
 * Quên mật khẩu (QT-TK-08). Form email chỉ hiện khi máy chủ báo đã cấu hình gửi email
 * (`GET /api/auth/password-reset/status`); nếu chưa, trang hướng dẫn nhờ BQL cấp mật khẩu tạm.
 */
export function ForgotPasswordPage() {
  const status = useQuery({
    queryKey: ['password-reset-status'],
    queryFn: ({ signal }) =>
      apiFetch<{ emailEnabled: boolean }>('/api/auth/password-reset/status', { signal }),
  });

  if (status.isPending) {
    return (
      <AuthCard icon="mail">
        <title>Quên mật khẩu · vBloom</title>
        <h1>Quên mật khẩu?</h1>
        <Loading label="Đang kiểm tra…" />
      </AuthCard>
    );
  }

  if (status.isError) {
    return (
      <AuthCard icon="mail" tone="error">
        <title>Quên mật khẩu · vBloom</title>
        <h1>Quên mật khẩu?</h1>
        <ErrorState error={status.error} retry={() => void status.refetch()} />
      </AuthCard>
    );
  }

  if (!status.data.emailEnabled) {
    return (
      <AuthCard icon="mail">
        <title>Quên mật khẩu · vBloom</title>
        <h1>Quên mật khẩu?</h1>
        <Notice tone="info">
          <p>
            Hệ thống chưa gửi được email đặt lại mật khẩu. Hãy liên hệ Ban quản lý làng hoa Tây Tựu
            để được cấp mật khẩu tạm thời.
          </p>
          <p>
            Sau khi đăng nhập bằng mật khẩu tạm, bạn nên đổi sang mật khẩu của riêng mình ở trang
            Tài khoản.
          </p>
        </Notice>
        <div className={styles.cardActions}>
          <ActionLink to="/dang-nhap">Quay lại đăng nhập</ActionLink>
        </div>
      </AuthCard>
    );
  }

  return <RequestFlow />;
}

function RequestFlow() {
  const [email, setEmail] = useState('');
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [error, setError] = useState<string[]>();
  const [countdown, setCountdown] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const send = useMutation({
    mutationFn: (targetEmail: string) =>
      apiFetch<{ message: string }>('/api/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail }),
      }),
    onSuccess: (_data, targetEmail) => {
      setSubmittedEmail(targetEmail);
      writeStoredResetEmail(targetEmail);
      setCountdown(60);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.details.fields?.email?.length)
        setError(e.details.fields.email);
    },
  });

  useEffect(() => {
    if (countdown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCountdown((seconds) => (seconds > 1 ? seconds - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  const didMount = useRef(false);
  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      return;
    }
    headingRef.current?.focus();
  }, [submittedEmail]);

  if (submittedEmail) {
    const masked = maskEmail(submittedEmail);
    return (
      <AuthCard icon="mail" tone="success">
        <title>Kiểm tra hộp thư · vBloom</title>
        <h1 ref={headingRef} tabIndex={-1}>
          Kiểm tra hộp thư
        </h1>
        <Notice tone="success">
          <p>{send.data?.message}</p>
          <p>
            Địa chỉ đã nhập: <strong>{masked}</strong>
          </p>
        </Notice>
        <p className={styles.cardLead}>
          Chưa thấy thư sau vài phút? Kiểm tra thư mục thư rác, gửi lại liên kết hoặc thử địa chỉ
          khác.
        </p>
        {send.isError && <Notice tone="error">{send.error.message}</Notice>}
        <div className={styles.cardActions}>
          <ActionLink to="/dang-nhap">Quay lại đăng nhập</ActionLink>
          <Button
            type="button"
            tone="secondary"
            busy={send.isPending}
            disabled={countdown > 0}
            onClick={() => send.mutate(submittedEmail)}
          >
            {send.isPending ? 'Đang gửi…' : countdown > 0 ? `Gửi lại (${countdown}s)` : 'Gửi lại'}
          </Button>
          <Button
            type="button"
            tone="quiet"
            disabled={send.isPending}
            onClick={() => {
              send.reset();
              setSubmittedEmail(null);
            }}
          >
            Dùng email khác
          </Button>
        </div>
      </AuthCard>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (send.isPending) return;
    const normalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      setError(['Nhập email hợp lệ.']);
      return;
    }
    setError(undefined);
    send.mutate(normalized);
  };

  return (
    <AuthCard icon="mail">
      <title>Quên mật khẩu · vBloom</title>
      <h1 ref={headingRef} tabIndex={-1}>
        Quên mật khẩu?
      </h1>
      <p className={styles.cardLead}>
        Nhập email đăng ký tài khoản. Chúng tôi sẽ gửi liên kết để bạn đặt lại mật khẩu mới.
      </p>
      <form noValidate onSubmit={submit}>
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
            aria-invalid={Boolean(error?.length)}
            aria-describedby={error?.length ? 'email-error' : undefined}
            onChange={(event) => {
              setEmail(event.target.value);
              setError(undefined);
            }}
          />
        </Field>
        {send.isError && !error?.length && <Notice tone="error">{send.error.message}</Notice>}
        <Button type="submit" busy={send.isPending}>
          {send.isPending ? 'Đang gửi…' : 'Gửi liên kết đặt lại'}
        </Button>
      </form>
      <div className={styles.cardFooter}>
        <Link to="/dang-nhap">Quay lại đăng nhập</Link>
      </div>
    </AuthCard>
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

  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [prefillEmail] = useState(() => readStoredResetEmail());
  const statusHeadingRef = useRef<HTMLHeadingElement>(null);

  const reset = useMutation({
    mutationFn: (password: string) =>
      apiFetch('/api/auth/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword: password }),
      }),
    // Mọi phiên cũ đã bị đóng ở máy chủ; bỏ phiên đang nhớ để header không còn hiện đã đăng nhập.
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: sessionKey });
      writeStoredResetEmail('');
    },
    onError: (e) => {
      if (e instanceof ApiError && e.details.fields) {
        setErrors(
          Object.fromEntries(
            Object.entries(e.details.fields).filter(([, list]) => list.length > 0),
          ),
        );
      }
    },
  });

  const invalidLink =
    !token ||
    (reset.error instanceof ApiError && reset.error.details.code === 'RESET_TOKEN_INVALID');

  const stateKey = reset.isSuccess ? 'success' : invalidLink ? 'invalid' : 'form';
  useEffect(() => {
    if (stateKey !== 'form') statusHeadingRef.current?.focus();
  }, [stateKey]);

  if (reset.isSuccess) {
    return (
      <AuthCard icon="check" tone="success">
        <title>Đã đổi mật khẩu · vBloom</title>
        <h1 ref={statusHeadingRef} tabIndex={-1}>
          Đã đổi mật khẩu
        </h1>
        <p className={styles.cardLead}>
          Mọi phiên đăng nhập cũ đã được đóng. Hãy đăng nhập bằng mật khẩu mới của bạn.
        </p>
        <div className={styles.cardActions}>
          <ActionLink to="/dang-nhap" state={prefillEmail ? { email: prefillEmail } : undefined}>
            Đăng nhập
          </ActionLink>
        </div>
      </AuthCard>
    );
  }

  if (invalidLink) {
    return (
      <AuthCard icon="linkOff" tone="error">
        <title>Liên kết đã hết hạn · vBloom</title>
        <h1 ref={statusHeadingRef} tabIndex={-1}>
          Liên kết đã hết hạn
        </h1>
        <Notice tone="error">
          {token
            ? (reset.error?.message ?? '')
            : 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Hãy yêu cầu liên kết mới.'}
        </Notice>
        <div className={styles.cardActions}>
          <ActionLink to="/quen-mat-khau">Yêu cầu liên kết mới</ActionLink>
          <ActionLink to="/dang-nhap" quiet>
            Quay lại đăng nhập
          </ActionLink>
        </div>
      </AuthCard>
    );
  }

  const rules = checkPasswordRules(newPassword, confirm);
  const ruleItems = [
    { key: 'length', ok: rules.length, label: 'Từ 8–128 ký tự' },
    { key: 'letter', ok: rules.hasLetter, label: 'Có ít nhất 1 chữ cái' },
    { key: 'number', ok: rules.hasNumber, label: 'Có ít nhất 1 chữ số' },
    { key: 'match', ok: rules.matches, label: 'Hai mật khẩu khớp nhau' },
  ];
  const remainingRules = ruleItems.filter((rule) => !rule.ok).length;
  const hasPasswordInput = newPassword.length > 0 || confirm.length > 0;
  const ruleAnnouncement = !hasPasswordInput
    ? ''
    : remainingRules === 0
      ? 'Mật khẩu đã đạt yêu cầu'
      : `Còn ${remainingRules} điều kiện chưa đạt`;
  const hasFieldErrors = Object.values(errors).some((list) => list.length > 0);
  const clearFieldError = (field: string) => {
    setErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  return (
    <AuthCard icon="key">
      <title>Đặt lại mật khẩu · vBloom</title>
      <h1>Đặt lại mật khẩu</h1>
      <p className={styles.cardLead}>
        Chọn mật khẩu mới cho tài khoản của bạn. Liên kết chỉ dùng được một lần.
      </p>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (reset.isPending) return;
          const found: Record<string, string[]> = {};
          if (!PASSWORD_RULE.test(newPassword)) {
            found.newPassword = ['Từ 8–128 ký tự, có chữ và số.'];
          }
          if (newPassword !== confirm) {
            found.confirm = ['Hai mật khẩu chưa giống nhau.'];
          }
          setErrors(found);
          if (!Object.keys(found).length) reset.mutate(newPassword);
        }}
      >
        <Field name="newPassword" label="Mật khẩu mới" error={errors.newPassword}>
          <PasswordField
            id="newPassword"
            name="newPassword"
            autoComplete="new-password"
            maxLength={128}
            required
            value={newPassword}
            aria-invalid={Boolean(errors.newPassword?.length)}
            aria-describedby={
              errors.newPassword?.length ? 'newPassword-error password-rules' : 'password-rules'
            }
            onChange={(event) => {
              setNewPassword(event.target.value);
              clearFieldError('newPassword');
              if (reset.error instanceof ApiError && reset.error.details.fields) reset.reset();
            }}
          />
        </Field>
        <Field name="confirm" label="Nhập lại mật khẩu mới" error={errors.confirm}>
          <PasswordField
            id="confirm"
            name="confirm"
            autoComplete="new-password"
            maxLength={128}
            required
            value={confirm}
            aria-invalid={Boolean(errors.confirm?.length)}
            aria-describedby={
              errors.confirm?.length ? 'confirm-error password-rules' : 'password-rules'
            }
            onChange={(event) => {
              setConfirm(event.target.value);
              clearFieldError('confirm');
              if (reset.error instanceof ApiError && reset.error.details.fields) reset.reset();
            }}
          />
        </Field>
        <ul id="password-rules" className={styles.ruleList}>
          {ruleItems.map((rule) => (
            <li
              key={rule.key}
              className={`${styles.ruleItem} ${rule.ok ? styles.rulePass : ''}`.trim()}
            >
              <Icon name={rule.ok ? 'check' : 'x'} />
              <span>
                {rule.label}
                <span className={styles.srOnly}>{rule.ok ? ' — Đạt' : ' — Chưa đạt'}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className={styles.srOnly} aria-live="polite" aria-atomic="true">
          {ruleAnnouncement}
        </p>
        {reset.isError && !hasFieldErrors && <Notice tone="error">{reset.error.message}</Notice>}
        <Button type="submit" busy={reset.isPending}>
          {reset.isPending ? 'Đang lưu…' : 'Đặt mật khẩu mới'}
        </Button>
      </form>
      <div className={styles.cardFooter}>
        <Link to="/dang-nhap">Quay lại đăng nhập</Link>
      </div>
    </AuthCard>
  );
}
