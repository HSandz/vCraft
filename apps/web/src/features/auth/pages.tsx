import { RegistrationNotice } from './registration-notice';
import { BottomSheet } from '../../components/drawer';
import { FactList } from '../../components/fact-list';
import { PanelPresence } from '../../components/panel-presence';
import { TwoFactor } from './two-factor';
import { authenticate, changePassword, FINANCE_ROLES } from './api';
import {
  AddressBook,
  BusinessDetails,
  Devices,
  NotificationPrefsPanel,
  PrivacyPanel,
  ProfileForm,
} from './account-profile';
import { PasswordField, TextField } from '../../components/controls';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Link,
  Navigate,
  useBlocker,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router';
import { TabIndicator, TabLabel } from '../../components/tabs';
import { ApiError } from '../../lib/api';
import { fieldErrorsFrom, type FieldErrors } from '../../lib/field-errors';
import { notify } from '../../lib/notify';
import { useTabStrip } from '../../lib/use-active-in-view';
import {
  Button,
  ConfirmDialog,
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
} from './api';
import { DetailLayout } from '../workspace/detail-layout';
import { Workspace } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import { RefundReminder, RefundsPanel, useMyRefunds } from '../payments/refunds';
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
  const [errors, setErrors] = useState<FieldErrors>({});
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
      return authenticate(mode, data);
    },
    onSuccess: (data) => {
      client.clear();
      client.setQueryData(sessionKey, data);
      navigate(loginDestination(data.user, params), { replace: true });
    },
    onError: (error) => setErrors(fieldErrorsFrom(error)),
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
            <RegistrationNotice />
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
      const statusAllowed = (farm.statuses ?? ['active']).includes(user.farm.status);
      // Trạng thái nhà vườn chưa đủ (chờ duyệt, cần bổ sung, tạm ngưng): chủ vườn xem được hồ sơ;
      // nhân viên không có trang khả dụng trong kênh nhà vườn nên giữ ở trang báo quyền với lối về mua hàng.
      if (!statusAllowed) {
        if (user.farm.isOwner) return <Navigate to="/quan-ly/ho-so" replace />;
        return (
          <Workspace title="Nhà vườn hiện chưa hoạt động">
            <div className={workspace.panel}>
              <p>
                Nhà vườn {user.farm.name} hiện đang ở trạng thái{' '}
                <strong>{farmStatusLabel[user.farm.status].toLocaleLowerCase('vi')}</strong>. Nhân
                viên vườn chỉ làm việc trong kênh nhà vườn khi nhà vườn hoạt động trở lại; bạn vẫn
                sử dụng khu mua hàng bình thường.
              </p>
              <ActionLink to={roleHome(user)}>Về khu mua hàng</ActionLink>
            </div>
          </Workspace>
        );
      }
      const canOpenFarm = user.farm.status === 'active';
      return (
        <Workspace title="Chỉ chủ nhà vườn xem được nội dung này">
          <div className={workspace.panel}>
            <p>Mục này dành cho chủ nhà vườn. Bạn đang là nhân viên của {user.farm.name}.</p>
            <ActionLink to={canOpenFarm ? '/quan-ly' : roleHome(user)}>
              {canOpenFarm ? 'Về kênh nhà vườn' : 'Về khu mua hàng'}
            </ActionLink>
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

type AccountTabKey =
  'ho-so' | 'dia-chi' | 'hoa-don' | 'hoan-tien' | 'bao-mat' | 'thong-bao' | 'rieng-tu';

const HASH_TO_TAB: Record<string, AccountTabKey> = {
  '#ho-so': 'ho-so',
  '#dia-chi': 'dia-chi',
  '#hoa-don': 'hoa-don',
  '#hoan-tien': 'hoan-tien',
  '#bao-mat': 'bao-mat',
  '#phien': 'bao-mat',
  '#xac-thuc-hai-buoc': 'bao-mat',
  '#mat-khau': 'bao-mat',
  '#tuy-chon': 'thong-bao',
  '#thong-bao': 'thong-bao',
  '#rieng-tu': 'rieng-tu',
};

function AccountContent() {
  const { data } = useSession();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const tabBaseId = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [dirty, setDirty] = useState(false);
  const [pendingTab, setPendingTab] = useState<AccountTabKey | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrollCue, setScrollCue] = useState({ left: false, right: false });
  const [error, setError] = useState<FieldErrors>({});

  const user = data?.user;
  const isMember = user?.role === 'member';
  const refunds = useMyRefunds(isMember).data;
  const hasFactor =
    user?.status === 'active' &&
    (Boolean(user.farm?.isOwner) || FINANCE_ROLES.some((role) => role === user.role));

  const tabs: { key: AccountTabKey; label: string; hint: string; icon: IconName }[] = [
    {
      key: 'ho-so',
      label: 'Hồ sơ',
      hint: 'Họ tên, số điện thoại và thông tin vai trò',
      icon: 'user',
    },
    { key: 'dia-chi', label: 'Địa chỉ', hint: 'Sổ địa chỉ nhận hoa mặc định', icon: 'mapPin' },
    ...(isMember
      ? [
          {
            key: 'hoa-don' as const,
            label: 'Hóa đơn',
            hint: 'Thông tin xuất hóa đơn VAT',
            icon: 'receipt' as const,
          },
          {
            key: 'hoan-tien' as const,
            label: 'Hoàn tiền',
            hint: 'Tài khoản nhận hoàn và lịch sử hoàn tiền',
            icon: 'wallet' as const,
          },
        ]
      : []),
    {
      key: 'bao-mat',
      label: 'Bảo mật',
      hint: 'Đổi mật khẩu, xác thực 2FA và phiên đăng nhập',
      icon: 'shieldCheck',
    },
    {
      key: 'thong-bao',
      label: 'Thông báo',
      hint: 'Kênh email, Zalo/SMS nhận thông báo',
      icon: 'bell',
    },
    {
      key: 'rieng-tu',
      label: 'Quyền riêng tư',
      hint: 'Tải dữ liệu cá nhân hoặc ẩn danh tài khoản',
      icon: 'fileText',
    },
  ];

  const validKeys = new Set<AccountTabKey>(tabs.map((item) => item.key));
  const paramTab = params.get('muc') as AccountTabKey | null;
  const hashTab = HASH_TO_TAB[location.hash];
  const activeTab: AccountTabKey =
    paramTab && validKeys.has(paramTab)
      ? paramTab
      : hashTab && validKeys.has(hashTab)
        ? hashTab
        : 'ho-so';
  const activeIndex = Math.max(
    0,
    tabs.findIndex((item) => item.key === activeTab),
  );
  const activeItem = tabs[activeIndex] ?? tabs[0]!;
  const { stripRef, indicatorRef } = useTabStrip<HTMLDivElement>(activeTab);

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const syncScrollCue = () => {
      const maxScroll = strip.scrollWidth - strip.clientWidth;
      const nextLeft = strip.scrollLeft > 4;
      const nextRight = maxScroll > 4 && strip.scrollLeft < maxScroll - 4;
      setScrollCue((prev) =>
        prev.left === nextLeft && prev.right === nextRight
          ? prev
          : { left: nextLeft, right: nextRight },
      );
    };
    syncScrollCue();
    const observer = new ResizeObserver(syncScrollCue);
    observer.observe(strip);
    strip.addEventListener('scroll', syncScrollCue, { passive: true });
    return () => {
      observer.disconnect();
      strip.removeEventListener('scroll', syncScrollCue);
    };
  }, [stripRef, tabs.length, activeTab]);

  const scrollStripBy = (direction: -1 | 1) => {
    const strip = stripRef.current;
    if (!strip) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.scrollBy({
      left: direction * Math.max(140, Math.round(strip.clientWidth * 0.65)),
      behavior: reduced ? 'instant' : 'smooth',
    });
  };

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  const switchTab = (nextKey: AccountTabKey) => {
    if (nextKey === activeTab) return;
    if (dirty) {
      setPendingTab(nextKey);
      return;
    }
    const next = new URLSearchParams(params);
    if (nextKey === 'ho-so') next.delete('muc');
    else next.set('muc', nextKey);
    setParams(next);
  };

  const confirmLeave = () => {
    setDirty(false);
    if (pendingTab) {
      const target = pendingTab;
      setPendingTab(null);
      const next = new URLSearchParams(params);
      if (target === 'ho-so') next.delete('muc');
      else next.set('muc', target);
      setParams(next);
    } else if (blocker.state === 'blocked') {
      blocker.proceed();
    }
  };

  const cancelLeave = () => {
    setPendingTab(null);
    if (blocker.state === 'blocked') blocker.reset();
  };

  const closeMenu = (restoreTrigger = true) => {
    setMenuOpen(false);
    if (restoreTrigger) {
      requestAnimationFrame(() => menuTriggerRef.current?.focus());
    }
  };

  const handleTabKeyDown = (index: number, event: KeyboardEvent<HTMLButtonElement>) => {
    const total = tabs.length;
    const targets: Record<string, number> = {
      ArrowLeft: (index + total - 1) % total,
      ArrowRight: (index + 1) % total,
      Home: 0,
      End: total - 1,
    };
    const nextIndex = targets[event.key];
    if (nextIndex === undefined) return;
    event.preventDefault();
    const target = tabRefs.current[nextIndex];
    target?.focus();
    target?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  };

  const mutation = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      setDirty(false);
      notify.success('Đã đổi mật khẩu.');
      void client.invalidateQueries({ queryKey: sessionKey });
    },
    onError: (e) => {
      setError(fieldErrorsFrom(e));
      if (e instanceof ApiError && e.status === 409)
        return client.invalidateQueries({ queryKey: sessionKey });
    },
  });
  const clearPasswordError = (key: string) =>
    setError((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  return (
    <Workspace title="Tài khoản của bạn">
      <div className={styles.accountTabsWrap}>
        {user?.role === 'member' && !user.emailVerifiedAt && (
          <Notice tone="info">
            Hãy <Link to="/xac-minh-email">xác minh email</Link> để gửi yêu cầu báo giá.
          </Notice>
        )}
        {refunds && refunds.pendingTotal > 0 && !refunds.hasAccount && <RefundReminder />}
        <div className={styles.accountNavShell}>
          <div className={styles.accountMobileBar}>
            <div className={styles.accountMobileCurrent}>
              <span>
                Mục {activeIndex + 1}/{tabs.length}
              </span>
              <strong>{activeItem.label}</strong>
            </div>
            <button
              ref={menuTriggerRef}
              type="button"
              className={styles.accountMobileTrigger}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <span>Tất cả {tabs.length} mục</span>
              <Icon name="chevron" />
            </button>
          </div>

          <div
            className={styles.accountTabStripWrap}
            data-scroll-left={scrollCue.left ? 'true' : undefined}
            data-scroll-right={scrollCue.right ? 'true' : undefined}
          >
            {scrollCue.left && (
              <button
                type="button"
                tabIndex={-1}
                className={`${styles.tabScrollBtn} ${styles.tabScrollLeft}`}
                aria-label="Cuộn sang các mục trước"
                onClick={() => scrollStripBy(-1)}
              >
                <Icon name="chevron" />
              </button>
            )}
            <div
              ref={stripRef}
              className={styles.accountTablist}
              role="tablist"
              aria-label="Cài đặt tài khoản"
              data-scroll-left={scrollCue.left ? 'true' : undefined}
              data-scroll-right={scrollCue.right ? 'true' : undefined}
            >
              {tabs.map((item, index) => {
                const selected = item.key === activeTab;
                return (
                  <button
                    key={item.key}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`${tabBaseId}-${item.key}`}
                    aria-selected={selected}
                    tabIndex={selected ? 0 : -1}
                    className={styles.accountTab}
                    onClick={() => switchTab(item.key)}
                    onKeyDown={(event) => handleTabKeyDown(index, event)}
                  >
                    <TabLabel>{item.label}</TabLabel>
                  </button>
                );
              })}
              <TabIndicator ref={indicatorRef} />
            </div>
            {scrollCue.right && (
              <button
                type="button"
                tabIndex={-1}
                className={`${styles.tabScrollBtn} ${styles.tabScrollRight}`}
                aria-label="Cuộn sang các mục tiếp theo"
                onClick={() => scrollStripBy(1)}
              >
                <Icon name="chevron" />
              </button>
            )}
          </div>
        </div>

        <PanelPresence>
          {menuOpen && (
            <BottomSheet open title="Cài đặt tài khoản" onClose={() => closeMenu(true)}>
              <ul className={styles.accountSheetList}>
                {tabs.map((item) => {
                  const selected = item.key === activeTab;
                  return (
                    <li key={item.key}>
                      <button
                        type="button"
                        className={styles.accountSheetItem}
                        aria-current={selected ? 'true' : undefined}
                        onClick={() => {
                          closeMenu(false);
                          switchTab(item.key);
                        }}
                      >
                        <span className={styles.accountSheetIcon} aria-hidden="true">
                          <Icon name={item.icon} />
                        </span>
                        <span className={styles.accountSheetText}>
                          <strong>{item.label}</strong>
                          <span>{item.hint}</span>
                        </span>
                        {selected && (
                          <span className={styles.accountSheetCheck} aria-hidden="true">
                            <Icon name="check" />
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </BottomSheet>
          )}
        </PanelPresence>

        <div
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-${activeTab}`}
          className={styles.accountTabPanel}
        >
          {activeTab === 'ho-so' && (
            <DetailLayout
              aside={
                <section className={workspace.panel} aria-label="Tóm tắt tài khoản">
                  <h2>Tóm tắt tài khoản</h2>
                  <FactList
                    items={[
                      { label: 'Email', value: user?.email, wide: true },
                      { label: 'Vai trò', value: user && roleLabel[user.role] },
                      { label: 'Nhà vườn', value: user?.farm?.name },
                      {
                        label: 'Vai trò ở vườn',
                        value:
                          user?.farm &&
                          (user.farm.isOwner ? farmRoleLabel.owner : farmRoleLabel.staff),
                      },
                      {
                        label: 'Trạng thái ở vườn',
                        value: user?.farm && farmStatusLabel[user.farm.status],
                      },
                      {
                        label: 'Trạng thái',
                        value: user?.status && (
                          <StatusPill
                            status={user.status}
                            label={ACCOUNT_STATUS_LABEL[user.status] ?? user.status}
                          />
                        ),
                      },
                    ]}
                  />
                </section>
              }
            >
              <section className={workspace.panel}>
                <h2 id="ho-so">Thông tin tài khoản</h2>
                {user && <ProfileForm user={user} onDirtyChange={setDirty} />}
              </section>
            </DetailLayout>
          )}

          {activeTab === 'dia-chi' && user && <AddressBook user={user} onDirtyChange={setDirty} />}

          {activeTab === 'hoa-don' && user && isMember && (
            <BusinessDetails user={user} onDirtyChange={setDirty} />
          )}

          {activeTab === 'hoan-tien' && isMember && <RefundsPanel onDirtyChange={setDirty} />}

          {activeTab === 'bao-mat' && (
            <div className={styles.securityStack}>
              <section className={workspace.panel}>
                <h2 id="mat-khau">Đổi mật khẩu</h2>
                <p>Sau khi đổi, các phiên đăng nhập khác sẽ được đóng.</p>
                <form
                  className={styles.accountForm}
                  onChange={() => setDirty(true)}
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
                    mutation.mutate(body, {
                      onSuccess: () => (e.target as HTMLFormElement).reset(),
                    });
                  }}
                >
                  <div className={styles.profileFields}>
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
                  </div>
                  {mutation.isError && <Notice tone="error">{mutation.error.message}</Notice>}
                  <Button type="submit" busy={mutation.isPending}>
                    {mutation.isPending ? 'Đang lưu…' : 'Đổi mật khẩu'}
                  </Button>
                </form>
              </section>
              {hasFactor && <TwoFactor />}
              {user && <Devices user={user} />}
            </div>
          )}

          {activeTab === 'thong-bao' && user && (
            <NotificationPrefsPanel user={user} onDirtyChange={setDirty} />
          )}

          {activeTab === 'rieng-tu' && user && <PrivacyPanel member={isMember} />}
        </div>
      </div>

      <ConfirmDialog
        open={pendingTab !== null || blocker.state === 'blocked'}
        title="Thay đổi chưa được lưu"
        confirmLabel="Bỏ thay đổi"
        danger
        onClose={cancelLeave}
        onConfirm={confirmLeave}
      >
        <p>
          Bạn có thay đổi chưa lưu trong mục hiện tại. Nếu rời đi ngay bây giờ, các thay đổi này sẽ
          bị mất.
        </p>
      </ConfirmDialog>
    </Workspace>
  );
}
