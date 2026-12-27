import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type FormEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Select, TextField } from '../../components/controls';
import { Icon, type IconName } from '../../components/icons';
import { Button, ConfirmDialog, Field, Notice } from '../../components/ui';
import { ApiError } from '../../lib/api';
import {
  fieldErrorsFrom,
  isFieldShown,
  unmatchedFieldMessages,
  type FieldErrors,
} from '../../lib/field-errors';
import { isMoneyShape, moneyAmount, moneyText } from '../../lib/format';
import { notify } from '../../lib/notify';
import { runCommand } from './api';
import { MenuContext } from './action-menu-context';
import { AnnounceContext } from './announce-context';
import { invalidateWorkspaceQueries } from './work-items';
import styles from './workspace.module.css';

export type Errors = FieldErrors;
export { json } from '../../lib/api';

/**
 * Gói mutation cho form: làm mới dữ liệu sau khi ghi, đưa lỗi theo trường của API (`fields`, kể cả khóa lồng
 * như `lines.0.quantity`) về `fields` để `Control` hiện cạnh ô nhập, và dồn lỗi của trường không có ô hiển thị
 * vào `error.message` để `Feedback` vẫn nói được lý do. `alias` đổi khóa API sang tên ô trên form.
 */
export function useWrite<T, V>(
  run: (input: V) => Promise<T>,
  onSuccess?: (data: T) => void,
  alias?: (key: string) => string | undefined,
) {
  const client = useQueryClient();
  const form = useRef<HTMLFormElement | null>(null);
  const aliasRef = useRef(alias);
  useEffect(() => {
    aliasRef.current = alias;
  }, [alias]);
  const [unmatched, setUnmatched] = useState<{ error: unknown; messages: string[] } | null>(null);
  const write = useMutation({
    mutationFn: run,
    onSuccess: async (data) => {
      await invalidateWorkspaceQueries(client);
      onSuccess?.(data);
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) {
        await invalidateWorkspaceQueries(client);
      }
    },
  });
  // onError có thể chạy trước khi React gắn aria-invalid. Chỉ dò các ô sau lần dựng lỗi này.
  useEffect(() => {
    const error = write.error;
    const target = form.current;
    if (!error || !target) return;
    const errors = fieldErrorsFrom(error, aliasRef.current);
    if (!Object.keys(errors).length) return;
    const frame = requestAnimationFrame(() => {
      if (!target.isConnected || form.current !== target) return;
      target.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      const messages = unmatchedFieldMessages(errors, (key) => isFieldShown(target, key));
      if (messages.length) setUnmatched({ error, messages });
    });
    return () => cancelAnimationFrame(frame);
  }, [write.error]);
  const fields = fieldErrorsFrom(write.error, alias);
  const error = useMemo(() => {
    const raw = write.error;
    if (!(raw instanceof ApiError) || unmatched?.error !== raw || !unmatched.messages.length)
      return raw;
    return new ApiError(raw.status, {
      ...raw.details,
      message: `${raw.details.message} ${unmatched.messages.join(' ')}`,
    });
  }, [write.error, unmatched]);
  return {
    ...write,
    error,
    fields,
    /** Gửi giá trị đã thu từ form; `form` để đưa tiêu điểm tới trường lỗi khi API trả lỗi theo trường. */
    run(target: HTMLFormElement | null, value: V) {
      if (write.isPending) return;
      form.current = target;
      write.mutate(value);
    },
    submit(event: FormEvent<HTMLFormElement>, value: V) {
      event.preventDefault();
      if (write.isPending) return;
      form.current = event.currentTarget;
      write.mutate(value);
    },
  };
}

interface ControlProps {
  name: string;
  label: string;
  errors?: Errors;
  hint?: string;
  liveHint?: boolean;
  defaultValue?: string | number | null;
  required?: boolean;
  disabled?: boolean;
}
type Input = ControlProps &
  (
    | ({ as?: 'input' } & Pick<
        ComponentPropsWithoutRef<'input'>,
        | 'type'
        | 'min'
        | 'max'
        | 'step'
        | 'maxLength'
        | 'minLength'
        | 'onChange'
        | 'autoComplete'
        | 'inputMode'
        | 'value'
        | 'placeholder'
      >)
    | ({ as: 'textarea' } & Pick<
        ComponentPropsWithoutRef<'textarea'>,
        'rows' | 'maxLength' | 'minLength' | 'placeholder' | 'value' | 'onChange'
      >)
    | {
        as: 'select';
        children: ReactNode;
        value?: string;
        onChange?: ComponentPropsWithoutRef<'select'>['onChange'];
      }
  );

export function Control(input: Input) {
  const id = useId();
  const { name, label, errors, hint, liveHint, defaultValue, as, required, disabled } = input;
  const error = errors?.[name];
  const props = {
    id,
    name,
    required,
    disabled,
    defaultValue: defaultValue ?? undefined,
    'aria-invalid': Boolean(error?.length),
    'aria-describedby':
      [hint && id + '-hint', error?.length && id + '-error'].filter(Boolean).join(' ') || undefined,
  };
  return (
    <Field name={id} label={label} hint={hint} liveHint={liveHint} error={error}>
      {as === 'select' ? (
        <Select
          {...props}
          onChange={input.onChange}
          {...(input.value !== undefined ? { value: input.value, defaultValue: undefined } : {})}
        >
          {input.children}
        </Select>
      ) : as === 'textarea' ? (
        <textarea
          {...props}
          rows={input.rows ?? 3}
          maxLength={input.maxLength}
          minLength={input.minLength}
          placeholder={input.placeholder}
          onChange={input.onChange}
          {...(input.value !== undefined ? { value: input.value, defaultValue: undefined } : {})}
        />
      ) : (
        <TextField
          {...props}
          type={input.type}
          min={input.min}
          max={input.max}
          step={input.step}
          maxLength={input.maxLength}
          minLength={input.minLength}
          placeholder={input.placeholder}
          onChange={input.onChange}
          autoComplete={input.autoComplete}
          inputMode={input.inputMode}
          {...(input.value !== undefined ? { value: input.value, defaultValue: undefined } : {})}
        />
      )}
    </Field>
  );
}

/**
 * Ô nhập tiền đồng (NT-TEC-03-4). Ô nhìn thấy là chữ có bàn phím số trên điện thoại và tự nhóm hàng nghìn
 * ("3200" → "3.200"; gõ "3.200" cũng ra 3.200, không bị hiểu là 3,2). Giá trị gửi đi nằm trong ô ẩn
 * cùng `name` dưới dạng số nguyên ("3200"), nên các form dùng `Number(values.get(name))` như trước.
 * `onAmount` báo số đồng hiện tại (null khi trống hoặc không hợp lệ) để tính thành tiền ngay.
 */
export function MoneyControl({
  name,
  label,
  errors,
  hint,
  defaultValue,
  required,
  disabled,
  max,
  onAmount,
}: {
  name: string;
  label: string;
  errors?: Errors;
  hint?: string;
  defaultValue?: number | null;
  required?: boolean;
  disabled?: boolean;
  max?: number;
  onAmount?: (amount: number | null) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const [text, setText] = useState(defaultValue ? moneyText(String(defaultValue)) : '');
  const [touched, setTouched] = useState(false);
  const amount = moneyAmount(text);
  const local = !text
    ? undefined
    : amount === null
      ? isMoneyShape(text)
        ? 'Nhập số tiền lớn hơn 0, ví dụ 3.200 hoặc 3200.'
        : 'Dấu chấm chỉ ngăn cách hàng nghìn và mỗi nhóm có đúng 3 chữ số, ví dụ 3.200 hoặc 3200.'
      : max && amount > max
        ? `Tối đa ${max.toLocaleString('vi-VN')} đồng.`
        : undefined;
  const shown = [...(errors?.[name] ?? []), ...(touched && local ? [local] : [])];
  const onAmountRef = useRef(onAmount);
  useEffect(() => {
    onAmountRef.current = onAmount;
  }, [onAmount]);
  useEffect(() => onAmountRef.current?.(local ? null : amount), [local, amount]);
  useEffect(() => input.current?.setCustomValidity(local ?? ''), [local]);
  useLayoutEffect(() => {
    if (caret.current === null || !input.current) return;
    // Đặt lại con trỏ sau khi nhóm lại chữ số, để sửa giữa chừng không nhảy về cuối.
    let seen = 0;
    let position = 0;
    while (position < text.length && seen < caret.current) {
      if (/\d/.test(text[position]!)) seen += 1;
      position += 1;
    }
    input.current.setSelectionRange(position, position);
    caret.current = null;
  }, [text]);
  return (
    <Field name={id} label={label} hint={hint} error={shown.length ? shown : undefined}>
      <TextField
        id={id}
        ref={input}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={15}
        required={required}
        disabled={disabled}
        value={text}
        data-field={name}
        aria-invalid={shown.length > 0}
        aria-describedby={
          [hint && id + '-hint', shown.length && id + '-error'].filter(Boolean).join(' ') ||
          undefined
        }
        onChange={(event) => {
          const raw = event.currentTarget;
          const typed = raw.value;
          const separators = (value: string) => value.replace(/\d/g, '').length;
          // Đang ở dạng đã nhóm và người dùng chỉ thêm/xóa chữ số: nhóm lại ("3.200" + "0" → "32.000").
          // Còn lại (gõ hay dán dấu phân cách, hoặc đang giữ chữ sai nhóm) thì chỉ nhận chữ như đã gõ,
          // và chỉ chuẩn hóa khi đúng dạng, để "3.20" hiện lỗi thay vì lặng lẽ thành 320.
          const grouped = text === moneyText(text) && separators(typed) <= separators(text);
          const next = grouped
            ? moneyText(typed)
            : isMoneyShape(typed.replace(/[^\d.,\s]/g, ''))
              ? moneyText(typed)
              : typed.replace(/[^\d.,\s]/g, '');
          const before = typed.slice(0, raw.selectionStart ?? typed.length);
          caret.current =
            next === typed.replace(/[^\d.,\s]/g, '') ? null : before.replace(/\D/g, '').length;
          setText(next);
        }}
        onBlur={() => setTouched(true)}
        onInvalid={() => setTouched(true)}
      />
      <input type="hidden" name={name} value={local || amount === null ? '' : amount} />
    </Field>
  );
}

export function Feedback({ error, success }: { error: Error | null; success?: string }) {
  return error ? (
    <Notice tone="error">{error.message}</Notice>
  ) : success ? (
    <Notice tone="success">{success}</Notice>
  ) : null;
}

/**
 * Nút thao tác gọi API. Thao tác không hoàn tác (QT-CH-06) phải truyền `confirm`: ngoài trang chỉ có
 * một nút; câu nêu hệ quả, lý do, ô nhập thêm và hộp "chấp nhận thiếu" nằm trong hộp thoại, được trình
 * duyệt kiểm tra khi bấm nút xác nhận. Nút đỏ đặc chỉ xuất hiện trong hộp thoại (thao tác `danger`).
 * Thao tác không cần xác nhận vẫn gửi thẳng từ form tại chỗ.
 */
export type CommandProps = {
  endpoint: string;
  label: string;
  body?: Record<string, unknown>;
  reason?: 'optional' | 'required';
  /** Đổi tên trường gửi lên API, nhãn và giới hạn độ dài của ô văn bản (mặc định `reason`, 0–500 ký tự). */
  reasonField?: { key: string; label: string; min?: number; max?: number; hint?: string };
  /** Ô nhập thêm đặt trong form (ví dụ giờ hạn mới) và hàm đổi giá trị form thành phần thân yêu cầu. */
  extra?: ReactNode | ((errors: Errors) => ReactNode);
  collect?: (values: FormData) => Record<string, unknown>;
  /** `notice` là lời báo kết quả; thao tác chuyển trang đưa nó vào `state` để trang đích hiện. */
  after?: (data: unknown, notice: string) => void;
  method?: string;
  confirmText?: string;
  /** Nút chính của bước tiếp theo (chỉ một nút chính trên mỗi trang). */
  primary?: boolean;
  /** Biểu tượng khi nút nằm trong menu thao tác. */
  icon?: IconName;
  /** Đưa cả ô nhập vào hộp thoại dù không phải thao tác phá hủy (ví dụ nút nằm trong bảng). */
  dialogFields?: boolean;
  /** Xử lý lỗi bên ngoài (ví dụ phiên 2FA hết hạn): trả `true` để đóng hộp thoại xác nhận ngay. */
  onCommandError?: (error: unknown) => boolean | void;
  /** Gọi khi mở hộp thoại xác nhận (chỉ khi nơi gọi cần đặt lại trạng thái phụ). */
  onOpenDialog?: () => void;
} & ({ danger: true; confirm: ReactNode } | { danger?: false; confirm?: ReactNode });

export function Command({
  endpoint,
  label,
  body,
  reason,
  reasonField,
  extra,
  collect,
  after,
  method = 'POST',
  danger,
  confirmText,
  confirm,
  primary,
  dialogFields,
  icon,
  onCommandError,
  onOpenDialog,
}: CommandProps) {
  const form = useRef<HTMLFormElement>(null);
  const menu = useContext(MenuContext);
  const announce = useContext(AnnounceContext);
  // Thao tác phá hủy chỉ hiện một nút; lý do được điền trong hộp thoại. Thao tác khác điền tại chỗ rồi mới xác nhận,
  // trừ khi nơi gọi chỉ đủ chỗ cho một nút (`dialogFields`).
  const fieldsInDialog = Boolean(confirm && (danger || dialogFields));
  // Hộp thoại chỉ được dựng từ lần mở đầu và giữ lại sau đó, để lý do đã gõ không mất khi bấm "Quay lại".
  const [dialog, setDialog] = useState<'unused' | 'open' | 'closed'>('unused');
  const pending = useRef<FormData | null>(null);
  const handledError = useRef<unknown>(null);
  const reasonKey = reasonField?.key ?? 'reason';
  const write = useWrite(
    async (values: FormData) => {
      try {
        return await runCommand(endpoint, method, {
          ...body,
          ...collect?.(values),
          ...(reason ? { [reasonKey]: String(values.get(reasonKey) ?? '').trim() } : {}),
          ...(confirmText ? { confirmPartial: values.get('confirmPartial') === 'on' } : {}),
        });
      } catch (error) {
        if (onCommandError?.(error) === true) {
          handledError.current = error;
          setDialog((state) => (state === 'open' ? 'closed' : state));
        }
        throw error;
      }
    },
    (data) => {
      handledError.current = null;
      setDialog((state) => (state === 'open' ? 'closed' : state));
      const notice = `Đã thực hiện: ${label.toLocaleLowerCase('vi')}.`;
      if (fieldsInDialog) {
        if (announce) announce(notice);
        else notify.success(notice);
      } else {
        notify.success(notice);
      }
      after?.(data, notice);
    },
  );
  // Menu đóng ngay khi chọn, nên lỗi của lệnh trong menu phải báo bằng lời nổi.
  const inMenu = Boolean(menu);
  useEffect(() => {
    if (inMenu && !fieldsInDialog && write.error && write.error !== handledError.current)
      notify.failure(write.error);
  }, [inMenu, fieldsInDialog, write.error]);
  const fields = (
    <>
      {typeof extra === 'function' ? extra(write.fields) : extra}
      {reason && (
        <Control
          name={reasonKey}
          label={reasonField?.label ?? `Lý do ${label.toLocaleLowerCase('vi')}`}
          hint={reasonField?.hint ?? (reason === 'optional' ? 'Không bắt buộc.' : undefined)}
          as="textarea"
          rows={reasonField ? 3 : 2}
          minLength={reasonField?.min}
          maxLength={reasonField?.max ?? 500}
          required={reason === 'required'}
          errors={write.fields}
        />
      )}
      {confirmText && (
        <label className={styles.check}>
          <input type="checkbox" name="confirmPartial" required /> {confirmText}
        </label>
      )}
    </>
  );
  const tone = danger ? 'dangerQuiet' : primary ? 'primary' : 'secondary';
  const menuIcon = menu && <Icon name={icon ?? (danger ? 'xCircle' : 'check')} />;
  const openDialog = () => {
    // Lỗi của lần gửi trước không còn đúng cho lần mở mới; lý do đã gõ vẫn giữ.
    handledError.current = null;
    write.reset();
    onOpenDialog?.();
    menu?.dismiss();
    setDialog('open');
  };
  const confirmDialog =
    confirm &&
    dialog !== 'unused' &&
    createPortal(
      <ConfirmDialog
        open={dialog === 'open'}
        title={`${label}?`}
        confirmLabel={label}
        danger={danger}
        busy={write.isPending}
        onClose={() => setDialog('closed')}
        onConfirm={() => {
          if (fieldsInDialog) return form.current?.requestSubmit();
          setDialog('closed');
          if (pending.current) write.run(form.current, pending.current);
        }}
      >
        {typeof confirm === 'string' ? <p>{confirm}</p> : confirm}
        {fieldsInDialog && (
          <form
            ref={form}
            className={styles.dialogFields}
            onSubmit={(event) => {
              // Sự kiện trong portal vẫn nổi bọt theo cây React: không để form bên ngoài nhận nhầm.
              event.stopPropagation();
              write.submit(event, new FormData(event.currentTarget));
            }}
          >
            {fields}
            <Feedback error={write.error} />
          </form>
        )}
      </ConfirmDialog>,
      document.body,
    );

  if (fieldsInDialog)
    return (
      <div className={styles.command}>
        <Button type="button" tone={tone} busy={write.isPending} onClick={openDialog}>
          {menuIcon}
          {label}
        </Button>
        {confirmDialog}
      </div>
    );

  return (
    <>
      <form
        ref={form}
        className={styles.command}
        onSubmit={(event) => {
          const values = new FormData(event.currentTarget);
          if (!confirm) return write.submit(event, values);
          event.preventDefault();
          if (write.isPending) return;
          pending.current = values;
          openDialog();
        }}
      >
        {fields}
        <Feedback error={write.error} />
        <Button tone={tone} busy={write.isPending}>
          {menuIcon}
          {write.isPending ? 'Đang gửi…' : label}
        </Button>
      </form>
      {confirmDialog}
    </>
  );
}
