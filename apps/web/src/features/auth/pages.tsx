import { PasswordField, Select, TextField } from '../../components/controls';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { apiFetch, apiUpload, ApiError } from '../../lib/api';
import { normalizePhone, safeReturn } from '../../lib/format';
import type { Category } from '../../lib/types';
import { Button, Field, ErrorState, Loading, ActionLink, ConfirmDialog } from '../../components/ui';
import { BrandImage } from '../../components/brand-image';
import { LotStamp } from '../../components/design';
import { ImagePicker } from '../../components/image-picker';
import { roleHome, roleLabel, sessionKey, useSession, type User } from './api';
import { validateAuth } from './validation';
import styles from './pages.module.css';

export function AuthPage() {
  const location = useLocation();
  const mode =
    location.pathname === '/dang-nhap'
      ? 'login'
      : location.pathname === '/dang-ky/nha-vuon'
        ? 'artisan'
        : 'buyer';
  return <AuthForm key={mode} mode={mode} />;
}
function AuthForm({ mode }: { mode: string }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [values, setValues] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [progress, setProgress] = useState<number>();
  const [confirm, setConfirm] = useState(false);
  const [registered, setRegistered] = useState(false);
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
        ...(mode !== 'login' ? { phone: normalizePhone(values.phone ?? '') } : {}),
      };
      if (mode === 'artisan') {
        const body = new FormData();
        Object.entries(data).forEach(([key, value]) => {
          if (value) body.append(key, value);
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
      navigate(params.has('tiep-tuc') ? safeReturn(params.get('tiep-tuc')) : roleHome(data.user), {
        replace: true,
      });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.details.fields)
        setErrors({
          ...error.details.fields,
          images: error.details.fields.files ?? error.details.fields.images ?? [],
        });
    },
    onSettled: () => {
      setProgress(undefined);
      setConfirm(false);
    },
  });
  const field = (
    name: string,
    label: string,
    type = 'text',
    autoComplete?: string,
    hint?: string,
    maxLength = 254,
  ) => {
    const Control = type === 'password' ? PasswordField : TextField;
    const visibleHint = name === 'password' && errors[name]?.length ? undefined : hint;
    return (
      <Field key={name} name={name} label={label} hint={visibleHint} error={errors[name]}>
        <Control
          id={name}
          name={name}
          type={type}
          autoComplete={autoComplete}
          maxLength={maxLength}
          required={name !== 'organization' && name !== 'note'}
          value={values[name] ?? ''}
          aria-invalid={!!errors[name]}
          aria-describedby={
            [visibleHint && `${name}-hint`, errors[name] && `${name}-error`]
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
  return (
    <AuthFrame>
      <title>{`${mode === 'login' ? 'Đăng nhập' : mode === 'artisan' ? 'Đăng ký nhà vườn' : 'Đăng ký khách mua'} · vBloom`}</title>
      <h1>
        {mode === 'login'
          ? 'Chào bạn trở lại'
          : mode === 'artisan'
            ? 'Đăng ký nhà vườn'
            : 'Đăng ký khách mua'}
      </h1>
      <p>
        {mode === 'artisan'
          ? 'Dành cho hộ trồng hoa tại Tây Tựu. Ban quản lý sẽ xem minh chứng trước khi duyệt.'
          : mode === 'buyer'
            ? 'Kết nối trực tiếp với nhà vườn cho những đơn hoa sỉ.'
            : 'Đăng nhập để tiếp tục công việc của bạn.'}
      </p>
      {registered ? (
        <div role="status">
          <h2>Đã gửi hồ sơ đăng ký</h2>
          <p>Bạn có thể đăng nhập để theo dõi hồ sơ trong khi chờ Ban quản lý duyệt.</p>
          <ActionLink to="/dang-nhap">Đăng nhập</ActionLink>
        </div>
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const found = validateAuth(values, mode, files);
            setErrors(found);
            if (!Object.keys(found).length) {
              if (mode === 'artisan') setConfirm(true);
              else mutation.mutate();
            }
          }}
        >
          {field('email', 'Email', 'email', 'email')}
          {field(
            'password',
            'Mật khẩu',
            'password',
            mode === 'login' ? 'current-password' : 'new-password',
            mode === 'login' ? undefined : 'Từ 8–128 ký tự, có chữ và số.',
            128,
          )}
          {mode !== 'login' && (
            <>
              {field(
                mode === 'artisan' ? 'ownerName' : 'fullName',
                mode === 'artisan' ? 'Họ tên chủ hộ' : 'Họ và tên',
                'text',
                'name',
                undefined,
                120,
              )}
              {field(
                'phone',
                'Số điện thoại',
                'tel',
                'tel',
                'Có thể nhập đầu +84; hệ thống sẽ chuẩn hóa.',
              )}
              {mode === 'buyer' &&
                field(
                  'organization',
                  'Tên đơn vị (không bắt buộc)',
                  'text',
                  'organization',
                  undefined,
                  160,
                )}
            </>
          )}
          {mode === 'artisan' && (
            <>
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
                    aria-invalid={Boolean(errors.mainCategoryId)}
                    aria-describedby={errors.mainCategoryId ? 'mainCategoryId-error' : undefined}
                    value={values.mainCategoryId ?? ''}
                    onChange={(e) => setValues({ ...values, mainCategoryId: e.target.value })}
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
              <ImagePicker
                files={files}
                onChange={setFiles}
                max={5}
                disabled={mutation.isPending}
                progress={progress}
              />
              {errors.images && <p role="alert">{errors.images.join(' ')}</p>}
              {field('note', 'Ghi chú (không bắt buộc)', 'text', 'off', undefined, 1000)}
            </>
          )}
          {mutation.isError && (
            <p className={styles.error} role="alert">
              {mutation.error.message}
            </p>
          )}
          <Button
            type="submit"
            disabled={mutation.isPending || (mode === 'artisan' && !categories.data)}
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
      )}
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
      <div className={styles.switches}>
        {mode === 'login' ? (
          <>
            <Link to="/dang-ky">Đăng ký khách mua</Link>
            <Link to="/dang-ky/nha-vuon">Đăng ký nhà vườn</Link>
          </>
        ) : (
          <Link to="/dang-nhap">Đã có tài khoản? Đăng nhập</Link>
        )}
      </div>
    </AuthFrame>
  );
}
function AuthFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.auth}>
      <aside data-theme="dark">
        <BrandImage
          name="hands-kraft"
          sizes="(max-width: 767px) 100vw, 900px"
          alt="Đôi tay gói hoa vào giấy kraft"
          priority
        />
        <p>Một bó hoa qua tay người trồng.</p>
      </aside>
      <section>{children}</section>
    </div>
  );
}

export function Protected({
  roles,
  children,
}: {
  roles?: User['role'][];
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
  if (roles && !roles.includes(session.data.user.role))
    return (
      <ErrorState
        error={
          new ApiError(403, {
            code: 'FORBIDDEN',
            message: 'Trang này dành cho vai trò khác. Hãy dùng điều hướng phù hợp tài khoản.',
          })
        }
      />
    );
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
      if (e instanceof ApiError) setError(e.details.fields ?? {});
    },
  });
  return (
    <AuthFrame>
      <title>Tài khoản · vBloom</title>
      <h1>Tài khoản của bạn</h1>
      <p>
        {data?.user?.fullName} · {data?.user && roleLabel[data.user.role]}
      </p>
      <h2>Đổi mật khẩu</h2>
      <p>Sau khi đổi, các phiên đăng nhập khác sẽ được đóng.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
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
        <Field name="currentPassword" label="Mật khẩu hiện tại" error={error.currentPassword}>
          <PasswordField
            aria-invalid={Boolean(error.currentPassword)}
            aria-describedby={error.currentPassword ? 'currentPassword-error' : undefined}
            id="currentPassword"
            name="currentPassword"
            autoComplete="current-password"
            required
            maxLength={128}
          />
        </Field>
        <Field
          name="newPassword"
          label="Mật khẩu mới"
          hint="Từ 8–128 ký tự, có chữ và số."
          error={error.newPassword}
        >
          <PasswordField
            aria-invalid={Boolean(error.newPassword)}
            aria-describedby={
              error.newPassword ? 'newPassword-error newPassword-hint' : 'newPassword-hint'
            }
            id="newPassword"
            name="newPassword"
            autoComplete="new-password"
            required
            maxLength={128}
          />
        </Field>
        {mutation.isError && <p role="alert">{mutation.error.message}</p>}
        {mutation.isSuccess && <p role="status">Đã đổi mật khẩu.</p>}
        <Button disabled={mutation.isPending}>
          {mutation.isPending ? 'Đang lưu…' : 'Đổi mật khẩu'}
        </Button>
      </form>
    </AuthFrame>
  );
}
export function StagePage({ role, title }: { role: User['role']; title: string }) {
  return (
    <Protected roles={[role]}>
      <title>{`${title} · vBloom`}</title>
      <section className={styles.stage}>
        <LotStamp size="lg" />
        <h1>{title}</h1>
        <p>“{title}” đang được chuẩn bị.</p>
        <ActionLink to="/tai-khoan">Tài khoản của tôi</ActionLink>{' '}
        <ActionLink to="/" quiet>
          Tham quan triển lãm
        </ActionLink>
      </section>
    </Protected>
  );
}
