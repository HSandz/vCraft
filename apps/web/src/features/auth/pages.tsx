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
import { PasswordField, Select, TextField } from '../../components/controls';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { apiFetch, apiUpload, ApiError } from '../../lib/api';
import { normalizePhone } from '../../lib/format';
import type { Category } from '../../lib/types';
import {
  Button,
  Field,
  ErrorState,
  Loading,
  ActionLink,
  ConfirmDialog,
  Notice,
  StatusPill,
} from '../../components/ui';
import { Icon, type IconName } from '../../components/icons';
import { BrandImage } from '../../components/brand-image';
import { InkIllustration, PaperTexture, PatternBand } from '../../components/ornament';
import { Stepper } from '../../components/stepper';
import type { StepItem } from '../../components/stepper-model';
import { ImagePicker } from '../../components/image-picker';
import { loginDestination, roleHome, roleLabel, sessionKey, useSession, type User } from './api';
import { Workspace } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import { validateAuth } from './validation';
import styles from './pages.module.css';

const CAPTIONS: Record<'login' | 'buyer' | 'artisan', string> = {
  login: 'Kết nối trực tiếp với nhà vườn Tây Tựu.',
  buyer: 'Đặt sỉ hoa Tây Tựu minh bạch từ gốc.',
  artisan: 'Hồ sơ minh bạch giúp khách sỉ tìm đúng vườn.',
};

const ARTISAN_REG_STEPS: StepItem[] = [
  { key: 'account', label: 'Tài khoản', note: 'Email, mật khẩu & liên hệ' },
  { key: 'farm', label: 'Nhà vườn', note: 'Tên vườn & hoa chủ lực' },
  { key: 'evidence', label: 'Minh chứng', note: 'Ảnh thực tế ruộng hoa' },
  { key: 'review', label: 'BQL duyệt', note: 'Kiểm tra và công khai' },
];

const ACCOUNT_STATUS_LABEL: Record<string, string> = {
  active: 'Đang hoạt động',
  pending: 'Chờ duyệt',
  rejected: 'Cần bổ sung',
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
    <AuthFrame
      splitIdentity
      caption="Gìn giữ nghề hoa Tây Tựu, minh bạch từ vườn tới tay người mua."
    >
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
  const mode: 'login' | 'artisan' | 'buyer' =
    location.pathname === '/dang-nhap'
      ? 'login'
      : location.pathname === '/dang-ky/nha-vuon'
        ? 'artisan'
        : 'buyer';
  const prefillEmail = (location.state as { email?: string } | null)?.email;
  return (
    <AuthForm key={mode} mode={mode} initialEmail={mode === 'login' ? prefillEmail : undefined} />
  );
}

function AuthForm({
  mode,
  initialEmail,
}: {
  mode: 'login' | 'artisan' | 'buyer';
  initialEmail?: string;
}) {
  const [params] = useSearchParams();
  const destination = params.get('tiep-tuc') ?? '';
  const loginPrompt = destination.startsWith('/yeu-cau-bao-gia/tao')
    ? 'Đăng nhập để tiếp tục soạn yêu cầu báo giá sỉ.'
    : destination.startsWith('/thanh-toan')
      ? 'Đăng nhập để chọn địa chỉ và thanh toán giỏ hoa.'
      : destination.startsWith('/trai-nghiem/')
        ? 'Đăng nhập để tiếp tục đặt lịch tham quan.'
        : 'Đăng nhập để tiếp tục công việc của bạn.';
  const navigate = useNavigate();
  const client = useQueryClient();
  const [values, setValues] = useState<Record<string, string>>((): Record<string, string> =>
    initialEmail ? { email: initialEmail } : {},
  );
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [progress, setProgress] = useState<number>();
  const [confirm, setConfirm] = useState(false);
  const [registered, setRegistered] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const successHeadingRef = useRef<HTMLHeadingElement>(null);

  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiFetch<Category[]>('/api/categories'),
    enabled: mode === 'artisan',
  });
  const mutation = useMutation({
    mutationFn: async () => {
      const data = {
        ...values,
        email: values.email?.trim().toLowerCase(),
        ...(mode !== 'login'
          ? {
              phone: normalizePhone(values.phone ?? ''),
              privacyConsent: values.privacyConsent === 'true',
            }
          : {}),
      };
      if (mode === 'artisan') {
        const body = new FormData();
        Object.entries(data).forEach(([key, value]) => {
          if (value !== undefined && value !== '') body.append(key, String(value));
        });
        files.forEach((file) => body.append('files', file));
        setProgress(0);
        await apiUpload('/api/artisans/register', body, setProgress);
        return null;
      }
      return apiFetch<{ user: User }>(`/api/auth/${mode === 'login' ? 'login' : 'register'}`, {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },
    onSuccess: (data) => {
      if (!data) {
        setRegistered(true);
        return;
      }
      client.clear();
      client.setQueryData(sessionKey, data);
      navigate(loginDestination(data.user, params), {
        replace: true,
      });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.details.fields) {
        const next: Record<string, string[]> = {};
        for (const [key, list] of Object.entries(error.details.fields)) {
          if (key === 'files') continue;
          if (list.length > 0) next[key] = list;
        }
        const imageErrors = error.details.fields.files ?? error.details.fields.images;
        if (imageErrors?.length) next.images = imageErrors;
        setErrors(next);
      }
    },
    onSettled: () => {
      setProgress(undefined);
      setConfirm(false);
    },
  });

  useEffect(() => {
    if (mutation.isError) errorRef.current?.focus();
  }, [mutation.isError, mutation.error]);

  useEffect(() => {
    if (registered) successHeadingRef.current?.focus();
  }, [registered]);

  if (registered) {
    return (
      <AuthCard icon="check" tone="success">
        <title>Đã gửi hồ sơ đăng ký · vBloom</title>
        <h1 ref={successHeadingRef} tabIndex={-1}>
          Đã gửi hồ sơ đăng ký
        </h1>
        <p className={styles.cardLead}>
          Bạn có thể đăng nhập để theo dõi hồ sơ trong khi chờ Ban quản lý duyệt.
        </p>
        <div className={styles.cardActions}>
          <ActionLink to="/dang-nhap" state={values.email ? { email: values.email } : undefined}>
            Đăng nhập
          </ActionLink>
          <ActionLink to="/" quiet>
            Về trang chủ
          </ActionLink>
        </div>
      </AuthCard>
    );
  }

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
          name={name}
          type={type}
          autoComplete={autoComplete}
          maxLength={maxLength}
          required={name !== 'organization' && name !== 'note'}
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

  const passwordFieldEl = field(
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
  );

  const showForgotInLoginError =
    mode === 'login' && mutation.error instanceof ApiError && mutation.error.status === 401;

  const artisanStep =
    files.length > 0
      ? 'review'
      : values.name && values.address && values.mainCategoryId
        ? 'evidence'
        : values.email && values.password && values.ownerName && values.phone
          ? 'farm'
          : 'account';

  return (
    <AuthFrame caption={CAPTIONS[mode]} stickyAside={mode === 'artisan'} splitIdentity>
      <title>{`${mode === 'login' ? 'Đăng nhập' : mode === 'artisan' ? 'Đăng ký nhà vườn' : 'Đăng ký khách mua'} · vBloom`}</title>
      {mode !== 'login' && (
        <div className={styles.roleCards} role="navigation" aria-label="Chọn vai trò đăng ký">
          <Link
            to="/dang-ky"
            className={`${styles.roleCard} ${mode === 'buyer' ? styles.roleCardActive : ''}`}
            aria-current={mode === 'buyer' ? 'page' : undefined}
          >
            <InkIllustration name="kraft-bunch" size={44} className={styles.roleCardInk} />
            <span>
              <strong>Tôi đến mua hoa</strong>
              <small>Đặt lẻ, đặt sỉ và gửi yêu cầu báo giá tới nhiều vườn.</small>
            </span>
          </Link>
          <Link
            to="/dang-ky/nha-vuon"
            className={`${styles.roleCard} ${mode === 'artisan' ? styles.roleCardActive : ''}`}
            aria-current={mode === 'artisan' ? 'page' : undefined}
          >
            <InkIllustration name="greenhouse" size={44} className={styles.roleCardInk} />
            <span>
              <strong>Tôi là nhà vườn Tây Tựu</strong>
              <small>Đăng ký gian hàng, nhật ký lô và đón khách tham quan.</small>
            </span>
          </Link>
        </div>
      )}
      <h1>
        {mode === 'login'
          ? 'Chào bạn trở lại'
          : mode === 'artisan'
            ? 'Đăng ký nhà vườn'
            : 'Đăng ký khách mua'}
      </h1>
      <p>
        {mode === 'artisan'
          ? 'Dành cho hộ trồng hoa tại Tây Tựu. Ban quản lý sẽ xem minh chứng thực tế trước khi duyệt gian hàng.'
          : mode === 'buyer'
            ? 'Kết nối trực tiếp với nhà vườn cho những đơn hoa sỉ và đơn lẻ tại vườn.'
            : loginPrompt}
      </p>
      {mode === 'artisan' && (
        <div className={styles.artisanStepperBox}>
          <Stepper
            steps={ARTISAN_REG_STEPS}
            current={artisanStep}
            label="Quy trình đăng ký và duyệt nhà vườn"
          />
          <nav className={workspace.jumps} aria-label="Phần đăng ký">
            <a href="#thong-tin">Tài khoản</a>
            <a href="#vuon">Nhà vườn</a>
            <a href="#minh-chung">Minh chứng</a>
          </nav>
        </div>
      )}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (mutation.isPending) return;
          const found = validateAuth(values, mode, files);
          setErrors(found);
          if (!Object.keys(found).length) {
            if (mode === 'artisan') setConfirm(true);
            else mutation.mutate();
          }
        }}
      >
        {mode === 'artisan' ? (
          <>
            <fieldset className={styles.fieldset}>
              <legend id="thong-tin">Tài khoản</legend>
              {field('email', 'Email', 'email', 'email')}
              {passwordFieldEl}
              {field('ownerName', 'Họ tên chủ hộ', 'text', 'name', undefined, 120)}
              {field(
                'phone',
                'Số điện thoại',
                'tel',
                'tel',
                'Có thể nhập đầu +84; hệ thống sẽ chuẩn hóa.',
              )}
            </fieldset>
            <fieldset className={styles.fieldset}>
              <legend id="vuon">Nhà vườn</legend>
              {field('name', 'Tên nhà vườn', 'text', 'organization', undefined, 80)}
              {field(
                'address',
                'Địa chỉ vườn tại Tây Tựu',
                'text',
                'street-address',
                undefined,
                255,
              )}
              {categories.isPending ? (
                <Loading />
              ) : categories.isError ? (
                <ErrorState error={categories.error} retry={() => void categories.refetch()} />
              ) : (
                <Field name="mainCategoryId" label="Loại hoa chính" error={errors.mainCategoryId}>
                  <Select
                    id="mainCategoryId"
                    name="mainCategoryId"
                    aria-invalid={Boolean(errors.mainCategoryId?.length)}
                    aria-describedby={
                      errors.mainCategoryId?.length ? 'mainCategoryId-error' : undefined
                    }
                    value={values.mainCategoryId ?? ''}
                    onChange={(e) => {
                      setValues({ ...values, mainCategoryId: e.target.value });
                      const next = { ...errors };
                      delete next.mainCategoryId;
                      setErrors(next);
                    }}
                  >
                    <option value="">Chọn loại hoa</option>
                    {categories.data.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              {field('note', 'Ghi chú (không bắt buộc)', 'text', 'off', undefined, 1000)}
            </fieldset>
            <fieldset className={styles.fieldset}>
              <legend id="minh-chung">Minh chứng</legend>
              <ImagePicker
                files={files}
                onChange={(nextFiles) => {
                  setFiles(nextFiles);
                  const next = { ...errors };
                  delete next.images;
                  setErrors(next);
                }}
                max={5}
                disabled={mutation.isPending}
                progress={progress}
              />
              {errors.images?.length ? (
                <Notice tone="error">{errors.images.join(' ')}</Notice>
              ) : null}
            </fieldset>
          </>
        ) : (
          <>
            {field('email', 'Email', 'email', 'email')}
            {passwordFieldEl}
            {mode === 'buyer' && (
              <>
                {field('fullName', 'Họ và tên', 'text', 'name', undefined, 120)}
                {field(
                  'phone',
                  'Số điện thoại',
                  'tel',
                  'tel',
                  'Có thể nhập đầu +84; hệ thống sẽ chuẩn hóa.',
                )}
                {field(
                  'organization',
                  'Tên đơn vị (không bắt buộc)',
                  'text',
                  'organization',
                  undefined,
                  160,
                )}
              </>
            )}
          </>
        )}
        {mode !== 'login' && (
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
        <Button
          type="submit"
          busy={mutation.isPending}
          disabled={mode === 'artisan' && !categories.data}
        >
          {mutation.isPending
            ? 'Đang gửi…'
            : mode === 'login'
              ? 'Đăng nhập'
              : mode === 'artisan'
                ? 'Gửi hồ sơ đăng ký'
                : 'Tạo tài khoản'}
        </Button>
      </form>
      <ConfirmDialog
        open={confirm}
        title="Gửi hồ sơ đăng ký nhà vườn?"
        busy={mutation.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={() => mutation.mutate()}
      >
        <p>
          Ban quản lý sẽ nhận thông tin và ảnh minh chứng của bạn. Tài khoản ở trạng thái Chờ duyệt;
          bạn cần đăng nhập để theo dõi hồ sơ.
        </p>
        {progress !== undefined && (
          <div role="status">
            <progress value={progress} max={100} /> {progress}% —{' '}
            {progress === 100 ? 'Đang kiểm tra và tối ưu ảnh…' : 'Đang tải ảnh…'}
          </div>
        )}
      </ConfirmDialog>
      {mode === 'login' ? (
        <p className={styles.switchLine}>
          Chưa có tài khoản? <Link to="/dang-ky">Đăng ký khách mua</Link> ·{' '}
          <Link to="/dang-ky/nha-vuon">Đăng ký nhà vườn</Link>
        </p>
      ) : (
        <p className={styles.switchLine}>
          Đã có tài khoản? <Link to="/dang-nhap">Đăng nhập</Link>
        </p>
      )}
    </AuthFrame>
  );
}

export function AuthFrame({
  caption = 'Kết nối trực tiếp với nhà vườn Tây Tựu.',
  stickyAside = false,
  splitIdentity = true,
  children,
}: {
  caption?: string;
  stickyAside?: boolean;
  splitIdentity?: boolean;
  children: React.ReactNode;
}) {
  const formContent = splitIdentity ? (
    <PaperTexture variant="giay-do" as="section" className={styles.authPaper}>
      <div className={styles.authFormInner}>{children}</div>
    </PaperTexture>
  ) : (
    <section>{children}</section>
  );

  return (
    <div
      className={`${styles.auth} ${stickyAside ? styles.authArtisan : ''} ${splitIdentity ? styles.authSplit : ''}`.trim()}
    >
      <aside data-theme="dark">
        {splitIdentity && <PatternBand tone="dark" className={styles.authBand} />}
        <BrandImage
          name="auth-login-tall"
          sizes="(max-width: 767px) 100vw, 50vw"
          alt="Người trồng hoa giữa ruộng cúc thắp đèn Tây Tựu (Ảnh minh họa AI)"
          priority
        />
        <div className={styles.authAsideBody}>
          {splitIdentity && <span className={styles.authVillageTag}>Tây Tựu · Hà Nội</span>}
          <p>{caption}</p>
          <small className={styles.authAiNote}>Ảnh minh họa AI</small>
        </div>
      </aside>
      {formContent}
    </div>
  );
}

export function Protected({
  roles,
  active = false,
  children,
}: {
  roles?: User['role'][];
  active?: boolean;
  children: React.ReactNode;
}) {
  const session = useSession();
  const location = useLocation();
  if (session.isPending) return <Loading label="Đang kiểm tra phiên…" />;
  if (session.isError)
    return <ErrorState error={session.error} retry={() => void session.refetch()} />;
  if (!session.data.user)
    return (
      <Navigate
        to={`/dang-nhap?tiep-tuc=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  if (
    roles &&
    !(
      roles.includes(session.data.user.role) ||
      (session.data.user.role === 'super_admin' && roles.includes('admin'))
    )
  )
    return (
      <Workspace title="Bạn không đủ quyền xem nội dung này">
        <div className={workspace.panel}>
          <p>Trang này dành cho vai trò khác.</p>
          <ActionLink to={roleHome(session.data.user)}>Về không gian của tôi</ActionLink>
        </div>
      </Workspace>
    );
  if (active && session.data.user.status !== 'active')
    return <Navigate to={roleHome(session.data.user)} replace />;
  return children;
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
    (data.user.role === 'artisan' || FINANCE_ROLES.some((role) => role === data.user?.role));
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
            {data?.user?.role === 'buyer' && (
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
            {data?.user?.role === 'buyer' && <BusinessDetails user={data.user} />}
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
