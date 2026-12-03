import { useId, type ChangeEventHandler } from 'react';
import { FilePicker } from '../../components/controls';
import { Field } from '../../components/ui';

export function WorkspaceFileInput({
  name = 'files',
  label,
  errors,
  disabled,
  required,
  multiple = true,
  cameraCapture = false,
  onChange,
  hint,
}: {
  name?: string;
  label: string;
  errors?: Record<string, string[]>;
  disabled?: boolean;
  required?: boolean;
  multiple?: boolean;
  cameraCapture?: boolean;
  onChange?: ChangeEventHandler<HTMLInputElement>;
  hint?: string;
}) {
  const id = useId();
  const error = errors?.[name];
  return (
    <Field name={id} label={label} error={error} hint={hint}>
      <FilePicker
        id={id}
        name={name}
        accept="image/jpeg,image/png,image/webp"
        multiple={multiple}
        cameraCapture={cameraCapture}
        disabled={disabled}
        required={required}
        onChange={onChange}
        aria-invalid={Boolean(error?.length)}
        aria-describedby={
          [hint && id + '-hint', error?.length && id + '-error'].filter(Boolean).join(' ') ||
          undefined
        }
      />
    </Field>
  );
}
