import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useBlocker, useNavigate } from 'react-router';
import { Select, TextField } from '../../components/controls';
import { ImagePicker } from '../../components/image-picker';
import { Stepper } from '../../components/stepper';
import type { StepItem } from '../../components/stepper-model';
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
import { Workspace } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import { applyForFarm } from './manage-api';
import manageStyles from './manage.module.css';

const STEPS: StepItem[] = [
  { key: 'farm', label: 'Nhà vườn', note: 'Tên vườn & hoa chủ lực' },
  { key: 'evidence', label: 'Minh chứng', note: 'Ảnh thực tế ruộng hoa' },
  { key: 'review', label: 'BQL duyệt', note: 'Kiểm tra và công khai' },
];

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
  if (user.farm) return <Navigate to="/quan-ly/ho-so" replace />;
  return (
    <Workspace title="Mở nhà vườn">
      <section className={workspace.panel}>
        <h2>Bán hoa trên vBloom như mở một gian hàng</h2>
        <p>
          Bạn vẫn mua hàng bằng tài khoản này như bình thường. Sau khi gửi hồ sơ, tài khoản có thêm
          “Kênh nhà vườn” ở trạng thái <strong>Chờ duyệt</strong>. Ban quản lý xem ảnh minh chứng
          thực tế rồi duyệt hoặc yêu cầu bổ sung; khi được duyệt, bạn bắt đầu đăng bán và nhận báo
          giá.
        </p>
      </section>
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
  const [activeSection, setActiveSection] = useState('chu-ho');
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

  const step =
    files.length > 0
      ? 'review'
      : values.name && values.address && values.mainCategoryId
        ? 'evidence'
        : 'farm';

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
    <div className={manageStyles.layout}>
      <nav className={manageStyles.sectionNav} aria-label="Các mục hồ sơ mở nhà vườn">
        <p className={manageStyles.navTitle}>Mục đăng ký</p>
        {[
          { id: 'chu-ho', label: 'Chủ hộ' },
          { id: 'nha-vuon', label: 'Nhà vườn' },
          { id: 'minh-chung', label: 'Ảnh minh chứng' },
        ].map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            className={manageStyles.navLink}
            aria-current={activeSection === item.id ? 'location' : undefined}
            onClick={() => setActiveSection(item.id)}
          >
            <span>{item.label}</span>
          </a>
        ))}
      </nav>
      <div className={manageStyles.sections}>
        <section className={workspace.panel} aria-labelledby="farm-apply">
          <h2 id="farm-apply">Hồ sơ nhà vườn</h2>
          <div className={authStyles.artisanStepperBox}>
            <Stepper steps={STEPS} current={step} label="Quy trình mở và duyệt nhà vườn" />
          </div>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmitCheck();
            }}
          >
            <fieldset id="chu-ho" className={`${authStyles.fieldset} ${manageStyles.sectionPanel}`}>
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
            <fieldset
              id="nha-vuon"
              className={`${authStyles.fieldset} ${manageStyles.sectionPanel}`}
            >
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
            <fieldset
              id="minh-chung"
              className={`${authStyles.fieldset} ${manageStyles.sectionPanel}`}
            >
              <legend>Minh chứng</legend>
              <ImagePicker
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
            <Button type="submit" busy={mutation.isPending} disabled={!categories.data}>
              {mutation.isPending ? 'Đang gửi…' : 'Gửi hồ sơ nhà vườn'}
            </Button>
          </form>
        </section>

        {isDirty && (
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
              <Button
                type="button"
                busy={mutation.isPending}
                disabled={!categories.data || mutation.isPending}
                onClick={handleSubmitCheck}
              >
                {mutation.isPending ? 'Đang gửi…' : 'Gửi hồ sơ nhà vườn'}
              </Button>
            </div>
          </div>
        )}
      </div>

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
    </div>
  );
}
