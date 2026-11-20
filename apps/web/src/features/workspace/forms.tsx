import {
  useId,
  useRef,
  type ComponentPropsWithoutRef,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Select, TextField } from '../../components/controls';
import { Button, Field } from '../../components/ui';
import { apiFetch, ApiError } from '../../lib/api';
import styles from './workspace.module.css';

export type Errors = Record<string, string[]>;
export const json = (method: string, data?: unknown): RequestInit => ({
  method,
  body: data === undefined ? undefined : JSON.stringify(data),
});

export function useWrite<T, V>(run: (input: V) => Promise<T>, onSuccess?: (data: T) => void) {
  const client = useQueryClient();
  const form = useRef<HTMLFormElement | null>(null);
  const write = useMutation({
    mutationFn: run,
    onSuccess: async (data) => {
      await client.invalidateQueries({ predicate: ({ queryKey }) => workspaceQuery(queryKey) });
      onSuccess?.(data);
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409)
        await client.invalidateQueries({ predicate: ({ queryKey }) => workspaceQuery(queryKey) });
      if (error instanceof ApiError && error.details.fields) {
        requestAnimationFrame(() =>
          form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        );
      }
    },
  });
  return {
    ...write,
    fields: write.error instanceof ApiError ? (write.error.details.fields ?? {}) : {},
    submit(event: FormEvent<HTMLFormElement>, value: V) {
      event.preventDefault();
      if (write.isPending) return;
      form.current = event.currentTarget;
      write.mutate(value);
    },
  };
}

function workspaceQuery(keys: readonly unknown[]) {
  return ['workspace', 'overview', 'notifications'].includes(String(keys[0]));
}

interface ControlProps {
  name: string;
  label: string;
  errors?: Errors;
  hint?: string;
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
      >)
    | ({ as: 'textarea' } & Pick<
        ComponentPropsWithoutRef<'textarea'>,
        'rows' | 'maxLength' | 'minLength'
      >)
    | {
        as: 'select';
        children: ReactNode;
        onChange?: ComponentPropsWithoutRef<'select'>['onChange'];
      }
  );

export function Control(input: Input) {
  const id = useId();
  const { name, label, errors, hint, defaultValue, as, required, disabled } = input;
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
    <Field name={id} label={label} hint={hint} error={error}>
      {as === 'select' ? (
        <Select {...props} onChange={input.onChange}>
          {input.children}
        </Select>
      ) : as === 'textarea' ? (
        <textarea
          {...props}
          rows={input.rows ?? 3}
          maxLength={input.maxLength}
          minLength={input.minLength}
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
          onChange={input.onChange}
          autoComplete={input.autoComplete}
          inputMode={input.inputMode}
        />
      )}
    </Field>
  );
}

export function Feedback({ error, success }: { error: Error | null; success?: string }) {
  return error ? (
    <p role="alert" className={styles.danger}>
      {error.message}
    </p>
  ) : success ? (
    <p role="status">{success}</p>
  ) : null;
}

export function Command({
  endpoint,
  label,
  body,
  reason,
  after,
  method = 'POST',
  danger,
  confirmText,
}: {
  endpoint: string;
  label: string;
  body?: Record<string, unknown>;
  reason?: 'optional' | 'required';
  after?: (data: unknown) => void;
  method?: string;
  danger?: boolean;
  confirmText?: string;
}) {
  const write = useWrite(
    (values: FormData) =>
      apiFetch(
        endpoint,
        json(method, {
          ...body,
          ...(reason ? { reason: String(values.get('reason') ?? '').trim() } : {}),
          ...(confirmText ? { confirmPartial: values.get('confirmPartial') === 'on' } : {}),
        }),
      ),
    after,
  );
  return (
    <form
      className={styles.command}
      onSubmit={(event) => write.submit(event, new FormData(event.currentTarget))}
    >
      {reason && (
        <Control
          name="reason"
          label={`Lý do · ${label.toLocaleLowerCase('vi')}`}
          as="textarea"
          rows={2}
          maxLength={500}
          required={reason === 'required'}
          errors={write.fields}
        />
      )}
      {confirmText && (
        <label className={styles.check}>
          <input type="checkbox" name="confirmPartial" required /> {confirmText}
        </label>
      )}
      <Feedback error={write.error} success={write.isSuccess ? 'Đã lưu thay đổi.' : undefined} />
      <Button tone={danger ? 'danger' : 'secondary'} disabled={write.isPending}>
        {write.isPending ? 'Đang gửi…' : label}
      </Button>
    </form>
  );
}
