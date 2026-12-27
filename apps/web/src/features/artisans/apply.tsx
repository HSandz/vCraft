import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PhotoTiles } from '../workspace/media';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useBlocker, useNavigate } from 'react-router';
import { Select, TextField } from '../../components/controls';
import {
  ActionLink,
  Button,
  ConfirmDialog,
  ErrorState,
  Field,
  Loading,
  Notice,
} from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useFieldErrors } from '../../lib/use-field-errors';
import { normalizePhone } from '../../lib/format';
import { notify } from '../../lib/notify';
import { sessionKey, resendEmailVerification, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { validateFarmApply } from '../auth/validation';
import authStyles from '../auth/pages.module.css';
import { getCategories } from '../catalog/api';
import { FormLayout } from '../workspace/detail-layout';
import { Workspace } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import { applyForFarm } from './manage-api';
import manageStyles from './manage.module.css';

/** Ảnh minh chứng do API báo ở khóa `files`, còn trên form là bộ chọn ảnh `images`. */
const imageAlias = (key: string) => (key === 'files' ? 'images' : undefined);

/** Mở nhà vườn: thành viên đã đăng nhập, đã xác minh email, nộp hồ sơ để Ban quản lý duyệt. */
export function FarmApplyPage() {
  return (
    <Protected roles={['member']}>
      <FarmApply />
    </Protected>
  );
}

function FarmApply() {
  const user = useSession().data?.user;
  if (!user) return null;
  if (user.farm?.isOwner) return <Navigate to="/quan-ly/ho-so" replace />;
  if (user.farm) {
    const activeFarm = user.farm.status === 'active';
    return (
      <Workspace title="Mở nhà vườn">
        <section className={workspace.panel} aria-labelledby="staff-already-in-farm">
          <h2 id="staff-already-in-farm">Tài khoản đang là nhân viên của {user.farm.name}</h2>
          <p>
            Mỗi tài khoản vBloom chỉ tham gia một nhà vườn. Tài khoản của bạn hiện thuộc{' '}
            <strong>{user.farm.name}</strong> với vai trò nhân viên vườn nên không mở hồ sơ nhà vườn
            riêng tại đây.
          </p>
          <p>
            {activeFarm
              ? 'Bạn có thể quay về tổng quan nhà vườn để làm việc, hoặc dùng khu mua hàng bình thường.'
              : 'Nhà vườn hiện chưa ở trạng thái hoạt động. Bạn vẫn có thể sử dụng khu mua hàng hoặc liên hệ chủ vườn.'}
          </p>
          <div className={authStyles.cardActions}>
            {activeFarm && <ActionLink to="/quan-ly">Về tổng quan nhà vườn</ActionLink>}
            <ActionLink tone={activeFarm ? 'secondary' : 'primary'} to="/khach-hang">
              Về khu mua hàng
            </ActionLink>
          </div>
        </section>
      </Workspace>
    );
  }
  return (
    <Workspace title="Mở nhà vườn">
      {user.emailVerifiedAt ? (
        <ApplyForm defaultOwnerName={user.fullName} defaultPhone={user.phone ?? ''} />
      ) : (
        <VerifyFirst />
      )}
    </Workspace>
  );
}

function VerifyFirst() {
  const resend = useMutation({
    mutationFn: resendEmailVerification,
    onSuccess: () => notify.success('Đã yêu cầu gửi thư xác minh mới'),
  });
  return (
    <section className={workspace.panel} aria-labelledby="farm-verify">
      <h2 id="farm-verify">Xác minh email trước khi nộp hồ sơ</h2>
      <p>
        Ban quản lý cần liên hệ bạn qua email đã xác minh. Mở hộp thư và làm theo liên kết, hoặc gửi
        lại thư xác minh rồi quay lại trang này.
      </p>
      {resend.isError && <Notice tone="error">{resend.error.message}</Notice>}
      <div className={authStyles.cardActions}>
        <Button busy={resend.isPending} onClick={() => resend.mutate()}>
          Gửi lại thư xác minh
        </Button>
        <ActionLink tone="quiet" to="/xac-minh-email">
          Xem hướng dẫn xác minh
        </ActionLink>
      </div>
    </section>
  );
}

function ApplyForm({
  defaultOwnerName,
  defaultPhone,
}: {
  defaultOwnerName: string;
  defaultPhone: string;
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const initialValues: Record<string, string> = {
    ownerName: defaultOwnerName,
    phone: defaultPhone,
  };
  const [values, setValues] = useState<Record<string, string>>(initialValues);
  const [files, setFiles] = useState<File[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const { errors, set: setErrors, setFromError, clear } = useFieldErrors(imageAlias);
  const [progress, setProgress] = useState<number>();
  const [confirm, setConfirm] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);

  const isDirty =
    !submitted &&
    (files.length > 0 ||
      values.ownerName !== defaultOwnerName ||
      values.phone !== defaultPhone ||
      Boolean(values.name || values.address || values.mainCategoryId || values.note));

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const blocker = useBlocker(isDirty);

  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: getCategories,
  });
  const mutation = useMutation({
    mutationFn: async () => {
      const body = new FormData();
      const data = { ...values, phone: normalizePhone(values.phone ?? '') };
      Object.entries(data).forEach(([key, value]) => {
        if (value !== undefined && value !== '') body.append(key, String(value));
      });
      files.forEach((file) => body.append('files', file));
      setProgress(0);
      await applyForFarm(body, setProgress);
    },
    onSuccess: async () => {
      setSubmitted(true);
      notify.success('Đã gửi hồ sơ nhà vườn');
      await client.invalidateQueries({ queryKey: sessionKey });
      navigate('/quan-ly/ho-so', { replace: true });
    },
    onError: (error) => {
      setFromError(error);
      // Đã có nhà vườn (409) hoặc email chưa xác minh (403): làm mới phiên để trang tự điều hướng.
      if (error instanceof ApiError && (error.status === 409 || error.status === 403))
        void client.invalidateQueries({ queryKey: sessionKey });
    },
    onSettled: () => {
      setProgress(undefined);
      setConfirm(false);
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
    required = true,
  ): ReactNode => (
    <Field key={name} name={name} label={label} hint={hint} error={errors[name]}>
      <TextField
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        maxLength={maxLength}
        required={required}
        value={values[name] ?? ''}
        aria-invalid={Boolean(errors[name]?.length)}
        aria-describedby={
          [hint && `${name}-hint`, errors[name]?.length && `${name}-error`]
            .filter(Boolean)
            .join(' ') || undefined
        }
        onChange={(e) => {
          setValues({ ...values, [name]: e.target.value });
          clear(name);
        }}
      />
    </Field>
  );

  const handleSubmitCheck = () => {
    if (mutation.isPending) return;
    const found = validateFarmApply(values, files);
    setErrors(found);
    if (!Object.keys(found).length) setConfirm(true);
  };

  const handleReset = () => {
    setValues({ ownerName: defaultOwnerName, phone: defaultPhone });
    setFiles([]);
    setErrors({});
    notify.info('Đã đặt lại biểu mẫu');
  };

  return (
    <>
      <FormLayout
        aside={
          <section className={workspace.panel} aria-labelledby="farm-after">
            <h2 id="farm-after">Sau khi gửi hồ sơ</h2>
            <ol className={manageStyles.afterSteps}>
              <li>
                Tài khoản có thêm “Kênh nhà vườn” ở trạng thái <strong>Chờ duyệt</strong>.
              </li>
              <li>Ban quản lý xem ảnh minh chứng rồi duyệt hoặc yêu cầu bổ sung.</li>
              <li>Được duyệt, bạn bắt đầu đăng bán và nhận báo giá.</li>
            </ol>
            <p>Bạn vẫn mua hàng bằng tài khoản này như bình thường.</p>
          </section>
        }
      >
        <section className={workspace.panel} aria-labelledby="farm-apply">
          <h2 id="farm-apply">Hồ sơ nhà vườn</h2>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmitCheck();
            }}
          >
            <fieldset id="chu-ho" className={manageStyles.applyGroup}>
              <legend>Chủ hộ</legend>
              {field('ownerName', 'Họ tên chủ hộ', 'text', 'name', undefined, 120)}
              {field(
                'phone',
                'Số điện thoại',
                'tel',
                'tel',
                'Có thể nhập đầu +84; hệ thống sẽ chuẩn hóa.',
              )}
            </fieldset>
            <fieldset id="nha-vuon" className={manageStyles.applyGroup}>
              <legend>Nhà vườn</legend>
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
                      clear('mainCategoryId');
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
              {field('note', 'Ghi chú (không bắt buộc)', 'text', 'off', undefined, 1000, false)}
            </fieldset>
            <fieldset id="minh-chung" className={manageStyles.applyGroup}>
              <legend>Minh chứng</legend>
              <PhotoTiles
                label="Ảnh minh chứng"
                files={files}
                onChange={(next) => {
                  setFiles(next);
                  clear('images');
                }}
                max={5}
                disabled={mutation.isPending}
                progress={progress}
              />
              {errors.images?.length ? (
                <Notice tone="error">{errors.images.join(' ')}</Notice>
              ) : null}
            </fieldset>
            {mutation.isError && (
              <Notice tone="error" focusRef={errorRef} tabIndex={-1}>
                {mutation.error.message}
              </Notice>
            )}
            {isDirty ? (
              <div className={manageStyles.saveBar} role="region" aria-label="Hồ sơ đang nhập">
                <div className={manageStyles.saveBarInfo}>
                  <span className={manageStyles.saveBarTitle}>Hồ sơ mở nhà vườn chưa gửi</span>
                  <span className={manageStyles.saveBarSub}>
                    Kiểm tra lại thông tin và ảnh minh chứng trước khi nộp cho Ban quản lý.
                  </span>
                </div>
                <div className={manageStyles.saveBarActions}>
                  <Button
                    type="button"
                    tone="quiet"
                    className={manageStyles.saveBarUndo}
                    disabled={mutation.isPending}
                    onClick={handleReset}
                  >
                    Hoàn tác
                  </Button>
                  <Button type="submit" busy={mutation.isPending} disabled={!categories.data}>
                    {mutation.isPending ? 'Đang gửi…' : 'Gửi hồ sơ nhà vườn'}
                  </Button>
                </div>
              </div>
            ) : (
              <Button type="submit" busy={mutation.isPending} disabled={!categories.data}>
                {mutation.isPending ? 'Đang gửi…' : 'Gửi hồ sơ nhà vườn'}
              </Button>
            )}
          </form>
        </section>
      </FormLayout>

      <ConfirmDialog
        open={confirm}
        title="Gửi hồ sơ nhà vườn?"
        busy={mutation.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={() => mutation.mutate()}
      >
        <p>
          Ban quản lý sẽ nhận thông tin và ảnh minh chứng của bạn. Nhà vườn ở trạng thái Chờ duyệt;
          bạn vẫn mua hàng bình thường và theo dõi hồ sơ trong Kênh nhà vườn.
        </p>
        {progress !== undefined && (
          <div role="status">
            <progress value={progress} max={100} /> {progress}% —{' '}
            {progress === 100 ? 'Đang kiểm tra và tối ưu ảnh…' : 'Đang tải ảnh…'}
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Rời trang khi chưa gửi hồ sơ?"
        confirmLabel="Rời trang"
        danger
        onClose={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      >
        <p>Thông tin và ảnh minh chứng bạn vừa nhập chưa được gửi. Nếu rời đi ngay sẽ bị mất.</p>
      </ConfirmDialog>
    </>
  );
}
