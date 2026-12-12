import { TwoFactor } from './two-factor';
import { FINANCE_ROLES } from './api';
import {
  AddressBook,
  BusinessDetails,
  Devices,
  NotificationPrefsPanel,
  PrivacyPanel,
  ProfileForm,
} from './account-profile';
import { PasswordField, TextField } from '../../components/controls';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { apiFetch, ApiError } from '../../lib/api';
import {
  Button,
  Field,
  ErrorState,
  Loading,
  ActionLink,
  Notice,
  StatusPill,
} from '../../components/ui';
import { Icon, type IconName } from '../../components/icons';
import { BrandImage } from '../../components/brand-image';
import {
  farmAccess,
  farmRoleLabel,
  farmStatusLabel,
  loginDestination,
  roleHome,
  roleLabel,
  sessionKey,
  useSession,
  type FarmStatus,
  type Role,
  type User,
} from './api';
import { Workspace } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import { validateAuth } from './validation';
import styles from './pages.module.css';

const CAPTIONS: Record<'login' | 'register', string> = {
  login: 'Đêm thắp đèn. Ngày nở hoa.',
  register: 'Chọn hoa ngay nơi hoa nở.',
};

const ACCOUNT_STATUS_LABEL: Record<string, string> = {
  active: 'Đang hoạt động',
  suspended: 'Tạm khóa',
};

export function AuthCard({
  icon,
  tone = 'accent',
  children,
}: {
  icon: IconName;
  tone?: 'accent' | 'success' | 'error';
  children: ReactNode;
}) {
  const badgeClass =
    tone === 'success'
      ? `${styles.cardBadge} ${styles.cardBadge_success}`
      : tone === 'error'
        ? `${styles.cardBadge} ${styles.cardBadge_error}`
        : styles.cardBadge;
  return (
    <AuthFrame caption="Gìn giữ nghề hoa Tây Tựu, minh bạch từ vườn tới tay người mua.">
      <div className={styles.authCardInner}>
        <div className={badgeClass} aria-hidden="true">
          <Icon name={icon} />
        </div>
        {children}
      </div>
    </AuthFrame>
  );
}

export function AuthPage() {
  const location = useLocation();
  const path = location.pathname.replace(/\/$/, '');
  const mode: 'login' | 'register' = path === '/dang-nhap' ? 'login' : 'register';
  const prefillEmail = (location.state as { email?: string } | null)?.email;
  return (
    <AuthForm key={mode} mode={mode} initialEmail={mode === 'login' ? prefillEmail : undefined} />
  );
}

function AuthForm({ mode, initialEmail }: { mode: 'login' | 'register'; initialEmail?: string }) {
  const [params] = useSearchParams();
  const destination = params.get('tiep-tuc') ?? '';
  const loginPrompt = destination.startsWith('/yeu-cau-bao-gia/tao')
    ? 'Đăng nhập để tiếp tục soạn yêu cầu báo giá sỉ.'
    : destination.startsWith('/thanh-toan')
      ? 'Đăng nhập để chọn địa chỉ và thanh toán giỏ hoa.'
      : destination.startsWith('/trai-nghiem/')
        ? 'Đăng nhập để tiếp tục đặt lịch tham quan.'
        : destination.startsWith('/mo-nha-vuon')
          ? 'Đăng nhập để mở nhà vườn của bạn trên vBloom.'
          : 'Đăng nhập để xem đơn hàng, lịch hẹn và tin nhắn.';
  const navigate = useNavigate();
  const client = useQueryClient();
  const [values, setValues] = useState<Record<string, string>>((): Record<string, string> =>
    initialEmail ? { email: initialEmail } : {},
  );
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const errorRef = useRef<HTMLDivElement>(null);

  const mutation = useMutation({
    mutationFn: () => {
      const data = {
        email: values.email?.trim().toLowerCase(),
        password: values.password,
        ...(mode === 'register'
          ? { fullName: values.fullName?.trim(), privacyConsent: values.privacyConsent === 'true' }
          : {}),
      };
      return apiFetch<{ user: User }>(`/api/auth/${mode}`, {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },
    onSuccess: (data) => {
      client.clear();
      client.setQueryData(sessionKey, data);
      navigate(loginDestination(data.user, params), { replace: true });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.details.fields) {
        const next: Record<string, string[]> = {};
        for (const [key, list] of Object.entries(error.details.fields)) {
          if (list.length > 0) next[key] = list;
        }
        setErrors(next);
      }
    },
  });

  useEffect(() => {
    if (mutation.isError) errorRef.current?.focus();
  }, [mutation.isError, mutation.error]);

  const field = (
    name: string,
    label: string,
    type = 'text',
    autoComplete?: string,
    hint?: string,
    maxLength = 254,
    labelAction?: ReactNode,
  ) => {
    const Control = type === 'password' ? PasswordField : TextField;
    const visibleHint = name === 'password' && errors[name]?.length ? undefined : hint;
    return (
      <Field
        key={name}
        name={name}
        label={label}
        labelAction={labelAction}
        hint={visibleHint}
        error={errors[name]}
      >
        <Control
          id={name}
          placeholder={
            type === 'email'
              ? 'ban@example.com'
              : type === 'password' && mode === 'login'
                ? 'Nhập mật khẩu'
                : undefined
          }
          name={name}
          type={type}
          autoComplete={autoComplete}
          maxLength={maxLength}
          required
          value={values[name] ?? ''}
          aria-invalid={Boolean(errors[name]?.length)}
          aria-describedby={
            [visibleHint && `${name}-hint`, errors[name]?.length && `${name}-error`]
              .filter(Boolean)
              .join(' ') || undefined
          }
          onChange={(e) => {
            setValues({ ...values, [name]: e.target.value });
            const next = { ...errors };
            delete next[name];
            setErrors(next);
          }}
        />
      </Field>
    );
  };

  const showForgotInLoginError =
    mode === 'login' && mutation.error instanceof ApiError && mutation.error.status === 401;

  return (
    <AuthFrame caption={CAPTIONS[mode]} mode={mode}>
      <title>{`${mode === 'login' ? 'Đăng nhập' : 'Đăng ký'} · vBloom`}</title>
      <h1>{mode === 'login' ? 'Chào bạn trở lại' : 'Tạo tài khoản vBloom'}</h1>
      <p className={styles.lead}>
        {mode === 'register'
          ? 'Một tài khoản để mua hoa, nhận báo giá và hẹn ngày ghé vườn. Muốn bán hoa, bạn có thể mở nhà vườn sau.'
          : loginPrompt}
      </p>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (mutation.isPending) return;
          const found = validateAuth(values, mode);
          setErrors(found);
          if (!Object.keys(found).length) mutation.mutate();
        }}
      >
        {mode === 'register' && field('fullName', 'Họ và tên', 'text', 'name', undefined, 120)}
        {field('email', 'Email', 'email', 'email')}
        {field(
          'password',
          'Mật khẩu',
          'password',
          mode === 'login' ? 'current-password' : 'new-password',
          mode === 'login' ? undefined : 'Từ 8–128 ký tự, có chữ và số.',
          128,
          mode === 'login' ? (
            <Link to="/quen-mat-khau" className={styles.inlineLink}>
              Quên mật khẩu?
            </Link>
          ) : undefined,
        )}
        {mode === 'register' && (
          <div className={styles.consentBlock}>
            <label className={styles.accountCheckbox}>
              <input
                type="checkbox"
                name="privacyConsent"
                checked={values.privacyConsent === 'true'}
                onChange={(e) => {
                  setValues({ ...values, privacyConsent: e.target.checked ? 'true' : '' });
                  const next = { ...errors };
                  delete next.privacyConsent;
                  setErrors(next);
                }}
              />{' '}
              Tôi đồng ý xử lý dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP và điều khoản vận hành
              của vBloom.
            </label>
            {errors.privacyConsent?.length ? (
              <Notice tone="error">{errors.privacyConsent.join(' ')}</Notice>
            ) : null}
          </div>
        )}
        {mutation.isError && (
          <Notice
            tone="error"
            focusRef={errorRef}
            tabIndex={-1}
            action={
              showForgotInLoginError ? <Link to="/quen-mat-khau">Quên mật khẩu?</Link> : undefined
            }
          >
            {mutation.error.message}
          </Notice>
        )}
        <Button type="submit" busy={mutation.isPending}>
          {mutation.isPending ? 'Đang gửi…' : mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
        </Button>
      </form>
      {mode === 'login' ? (
        <p className={styles.switchLine}>
          Chưa có tài khoản? <Link to="/dang-ky">Đăng ký</Link>
        </p>
      ) : (
        <p className={styles.switchLine}>
          Đã có tài khoản? <Link to="/dang-nhap">Đăng nhập</Link>
        </p>
      )}
    </AuthFrame>
  );
}

function AuthFrame({
  caption,
  mode = 'login',
  children,
}: {
  caption: string;
  mode?: keyof typeof CAPTIONS;
  children: ReactNode;
}) {
  return (
    <div className={styles.auth} data-mode={mode}>
      <section className={styles.authPaper}>
        <div className={styles.authFormInner}>{children}</div>
      </section>
      <aside data-theme="dark">
        <BrandImage
          name={mode === 'register' ? 'day-0530-harvest-tall' : 'auth-login-tall'}
          sizes="(max-width: 767px) 100vw, 48vw"
          alt=""
          priority
        />
        <div className={styles.authAsideBody}>
          <span className={styles.authVillageTag}>Làng hoa Tây Tựu · Hà Nội</span>
          <p>{caption}</p>
        </div>
      </aside>
    </div>
  );
}

/**
 * `roles` và `farm` theo luật OR như backend: vai trò nội bộ nằm trong `roles` thì qua; thành viên
 * qua khi nhà vườn của họ khớp `farm`. Chỉ truyền `roles` thì `member` cũng là một vai trò hợp lệ.
 */
export function Protected({
  roles,
  farm,
  children,
}: {
  /** Không còn tác dụng: tài khoản tạm khóa không có phiên. Chỉ giữ để các nơi gọi cũ biên dịch. */
  active?: boolean;
  roles?: Role[];
  farm?: { owner?: boolean; statuses?: FarmStatus[] };
  children: React.ReactNode;
}) {
  const session = useSession();
  const location = useLocation();
  if (session.isPending) return <Loading label="Đang kiểm tra phiên…" />;
  if (session.isError)
    return <ErrorState error={session.error} retry={() => void session.refetch()} />;
  const user = session.data.user;
  if (!user)
    return (
      <Navigate
        to={`/dang-nhap?tiep-tuc=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  if (!roles && !farm) return children;
  const roleOk =
    Boolean(roles) &&
    (roles!.includes(user.role) || (user.role === 'super_admin' && roles!.includes('admin'))) &&
    (user.role !== 'member' || !farm);
  if (roleOk || (farm && farmAccess(user, farm))) return children;
  if (farm && user.role === 'member') {
    if (user.farm) {
      // Trạng thái nhà vườn chưa đủ (chờ duyệt, cần bổ sung, tạm ngưng): chỉ xem được hồ sơ.
      if (!(farm.statuses ?? ['active']).includes(user.farm.status))
        return <Navigate to="/quan-ly/ho-so" replace />;
      return (
        <Workspace title="Chỉ chủ nhà vườn xem được nội dung này">
          <div className={workspace.panel}>
            <p>Mục này dành cho chủ nhà vườn. Bạn đang là nhân viên của {user.farm.name}.</p>
            <ActionLink to="/quan-ly">Về kênh nhà vườn</ActionLink>
          </div>
        </Workspace>
      );
    }
    return (
      <Workspace title="Bạn chưa có nhà vườn">
        <div className={workspace.panel}>
          <p>
            Khu này dành cho nhà vườn trên vBloom. Mở nhà vườn như mở một gian hàng: gửi hồ sơ, Ban
            quản lý duyệt, rồi bạn bắt đầu đăng bán.
          </p>
          <ActionLink to="/mo-nha-vuon">Mở nhà vườn</ActionLink>
        </div>
      </Workspace>
    );
  }
  return (
    <Workspace title="Bạn không đủ quyền xem nội dung này">
      <div className={workspace.panel}>
        <p>Trang này dành cho vai trò khác.</p>
        <ActionLink to={roleHome(user)}>Về không gian của tôi</ActionLink>
      </div>
    </Workspace>
  );
}

export function AccountPage() {
  return (
    <Protected>
      <AccountContent />
    </Protected>
  );
}

function AccountContent() {
  const { data } = useSession();
  const client = useQueryClient();
  const [error, setError] = useState<Record<string, string[]>>({});
  const mutation = useMutation({
    mutationFn: (body: Record<string, string>) =>
      apiFetch('/api/auth/change-password', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => void client.invalidateQueries({ queryKey: sessionKey }),
    onError: (e) => {
      if (e instanceof ApiError) {
        const next = e.details.fields
          ? Object.fromEntries(
              Object.entries(e.details.fields).filter(([, list]) => list.length > 0),
            )
          : {};
        setError(next);
        if (e.status === 409) return client.invalidateQueries({ queryKey: sessionKey });
      }
    },
  });
  const clearPasswordError = (key: string) =>
    setError((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  const hasFactor =
    data?.user?.status === 'active' &&
    (Boolean(data.user.farm?.isOwner) || FINANCE_ROLES.some((role) => role === data.user?.role));
  return (
    <Workspace title="Tài khoản của bạn">
      <div className={styles.preferences}>
        <div className={styles.settingsLayout}>
          <nav className={styles.settingsIndex} aria-label="Cài đặt tài khoản">
            <a href="#ho-so">
              <Icon name="user" />
              Hồ sơ
            </a>
            <a href="#dia-chi">
              <Icon name="mapPin" />
              Địa chỉ
            </a>
            {data?.user?.role === 'member' && (
              <a href="#hoa-don">
                <Icon name="receipt" />
                Hóa đơn
              </a>
            )}
            <a href="#phien">
              <Icon name="clock" />
              Phiên đăng nhập
            </a>
            {hasFactor && (
              <a href="#xac-thuc-hai-buoc">
                <Icon name="shieldCheck" />
                Xác thực hai bước
              </a>
            )}
            <a href="#tuy-chon">
              <Icon name="bell" />
              Thông báo
            </a>
            <a href="#rieng-tu">
              <Icon name="shieldCheck" />
              Quyền riêng tư
            </a>
            <a href="#mat-khau">
              <Icon name="key" />
              Mật khẩu
            </a>
          </nav>
          <div>
            <section className={workspace.panel}>
              <h2 id="ho-so">Thông tin tài khoản</h2>
              <dl className={styles.detailGrid}>
                <div className={styles.detailItem}>
                  <dt>Email</dt>
                  <dd>{data?.user?.email}</dd>
                </div>
                <div className={styles.detailItem}>
                  <dt>Vai trò</dt>
                  <dd>{data?.user && roleLabel[data.user.role]}</dd>
                </div>
                {data?.user?.farm && (
                  <div className={styles.detailItem}>
                    <dt>Nhà vườn</dt>
                    <dd>
                      {data.user.farm.name} ·{' '}
                      {data.user.farm.isOwner ? farmRoleLabel.owner : farmRoleLabel.staff} ·{' '}
                      {farmStatusLabel[data.user.farm.status]}
                    </dd>
                  </div>
                )}
                {data?.user?.status && (
                  <div className={styles.detailItem}>
                    <dt>Trạng thái</dt>
                    <dd>
                      <StatusPill
                        status={data.user.status}
                        label={ACCOUNT_STATUS_LABEL[data.user.status] ?? data.user.status}
                      />
                    </dd>
                  </div>
                )}
              </dl>
              {data?.user && <ProfileForm user={data.user} />}
            </section>
            {data?.user && <AddressBook user={data.user} />}
            {data?.user?.role === 'member' && <BusinessDetails user={data.user} />}
            {data?.user && <Devices user={data.user} />}
            {hasFactor && <TwoFactor />}
            {data?.user && <NotificationPrefsPanel user={data.user} />}
            {data?.user && <PrivacyPanel />}
            <section className={workspace.panel}>
              <h2 id="mat-khau">Đổi mật khẩu</h2>
              <p>Sau khi đổi, các phiên đăng nhập khác sẽ được đóng.</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (mutation.isPending) return;
                  const form = new FormData(e.currentTarget);
                  const body = Object.fromEntries(form) as Record<string, string>;
                  if (!/^(?=.*[A-Za-zÀ-ỹ])(?=.*\d).{8,128}$/.test(body.newPassword ?? '')) {
                    setError({ newPassword: ['Từ 8–128 ký tự, có chữ và số.'] });
                    return;
                  }
                  setError({});
                  mutation.mutate(body, { onSuccess: () => (e.target as HTMLFormElement).reset() });
                }}
              >
                <Field
                  name="currentPassword"
                  label="Mật khẩu hiện tại"
                  error={error.currentPassword}
                >
                  <PasswordField
                    aria-invalid={Boolean(error.currentPassword?.length)}
                    aria-describedby={
                      error.currentPassword?.length ? 'currentPassword-error' : undefined
                    }
                    id="currentPassword"
                    name="currentPassword"
                    autoComplete="current-password"
                    required
                    maxLength={128}
                    onChange={() => clearPasswordError('currentPassword')}
                  />
                </Field>
                <Field
                  name="newPassword"
                  label="Mật khẩu mới"
                  hint="Từ 8–128 ký tự, có chữ và số."
                  error={error.newPassword}
                >
                  <PasswordField
                    aria-invalid={Boolean(error.newPassword?.length)}
                    aria-describedby={
                      error.newPassword?.length
                        ? 'newPassword-error newPassword-hint'
                        : 'newPassword-hint'
                    }
                    id="newPassword"
                    name="newPassword"
                    autoComplete="new-password"
                    required
                    maxLength={128}
                    onChange={() => clearPasswordError('newPassword')}
                  />
                </Field>
                {mutation.isError && <Notice tone="error">{mutation.error.message}</Notice>}
                {mutation.isSuccess && <Notice tone="success">Đã đổi mật khẩu.</Notice>}
                <Button type="submit" busy={mutation.isPending}>
                  {mutation.isPending ? 'Đang lưu…' : 'Đổi mật khẩu'}
                </Button>
              </form>
            </section>
          </div>
        </div>
      </div>
    </Workspace>
  );
}
