import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useNavigate } from 'react-router';
import { Select, TextField } from '../../components/controls';
import { ImagePicker } from '../../components/image-picker';
import { Stepper } from '../../components/stepper';
import type { StepItem } from '../../components/stepper-model';
import { Button, ConfirmDialog, ErrorState, Field, Loading, Notice } from '../../components/ui';
import { apiFetch, apiUpload, ApiError } from '../../lib/api';
import { normalizePhone } from '../../lib/format';
import type { Category } from '../../lib/types';
import { sessionKey, useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { validateFarmApply } from '../auth/validation';
import authStyles from '../auth/pages.module.css';
import { json } from '../workspace/forms';
import { Workspace } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';

const STEPS: StepItem[] = [
  { key: 'farm', label: 'Nhà vườn', note: 'Tên vườn & hoa chủ lực' },
  { key: 'evidence', label: 'Minh chứng', note: 'Ảnh thực tế ruộng hoa' },
  { key: 'review', label: 'BQL duyệt', note: 'Kiểm tra và công khai' },
];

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
    mutationFn: () => apiFetch('/api/auth/verify-email/resend', json('POST')),
  });
  return (
    <section className={workspace.panel} aria-labelledby="farm-verify">
      <h2 id="farm-verify">Xác minh email trước khi nộp hồ sơ</h2>
      <p>
        Ban quản lý cần liên hệ bạn qua email đã xác minh. Mở hộp thư và làm theo liên kết, hoặc gửi
        lại thư xác minh rồi quay lại trang này.
      </p>
      {resend.isError && <Notice tone="error">{resend.error.message}</Notice>}
      {resend.isSuccess && (
        <Notice tone="success">Đã yêu cầu gửi thư mới. Hãy kiểm tra hộp thư.</Notice>
      )}
      <div className={authStyles.cardActions}>
        <Button busy={resend.isPending} onClick={() => resend.mutate()}>
          Gửi lại thư xác minh
        </Button>
        <Link to="/xac-minh-email">Xem hướng dẫn xác minh</Link>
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
  const [values, setValues] = useState<Record<string, string>>({
    ownerName: defaultOwnerName,
    phone: defaultPhone,
  });
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [progress, setProgress] = useState<number>();
  const [confirm, setConfirm] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);

  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiFetch<Category[]>('/api/categories'),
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
      await apiUpload('/api/artisans/apply', body, setProgress);
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: sessionKey });
      navigate('/quan-ly/ho-so', { replace: true, state: { notice: 'Đã gửi hồ sơ nhà vườn.' } });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.details.fields) {
        const next: Record<string, string[]> = {};
        for (const [key, list] of Object.entries(error.details.fields)) {
          if (key !== 'files' && list.length > 0) next[key] = list;
        }
        const imageErrors = error.details.fields.files ?? error.details.fields.images;
        if (imageErrors?.length) next.images = imageErrors;
        setErrors(next);
      }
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

  const clear = (name: string) =>
    setErrors((prev) => {
      if (!(name in prev)) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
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

  return (
    <section className={workspace.panel} aria-labelledby="farm-apply">
      <h2 id="farm-apply">Hồ sơ nhà vườn</h2>
      <div className={authStyles.artisanStepperBox}>
        <Stepper steps={STEPS} current={step} label="Quy trình mở và duyệt nhà vườn" />
      </div>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (mutation.isPending) return;
          const found = validateFarmApply(values, files);
          setErrors(found);
          if (!Object.keys(found).length) setConfirm(true);
        }}
      >
        <fieldset className={authStyles.fieldset}>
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
        <fieldset className={authStyles.fieldset}>
          <legend>Nhà vườn</legend>
          {field('name', 'Tên nhà vườn', 'text', 'organization', undefined, 80)}
          {field('address', 'Địa chỉ vườn tại Tây Tựu', 'text', 'street-address', undefined, 255)}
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
        <fieldset className={authStyles.fieldset}>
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
          {errors.images?.length ? <Notice tone="error">{errors.images.join(' ')}</Notice> : null}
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
    </section>
  );
}
