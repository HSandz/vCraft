import { useId, useRef, useState } from 'react';
import type { ComponentPropsWithRef } from 'react';
import { Icon } from './icons';
import styles from './controls.module.css';

type InputProps = ComponentPropsWithRef<'input'>;

export function TextField({ className = '', ...props }: InputProps) {
  return <input {...props} className={`${styles.field} ${className}`} />;
}

export function Radio(props: Omit<InputProps, 'type'>) {
  return <input {...props} type="radio" />;
}

export function PasswordField(props: Omit<InputProps, 'type'>) {
  const [shown, setShown] = useState(false);
  return (
    <div className={styles.withAction}>
      <TextField {...props} type={shown ? 'text' : 'password'} />
      <button
        type="button"
        className={styles.fieldAction}
        aria-label="Hiện mật khẩu"
        aria-pressed={shown}
        aria-controls={props.id}
        disabled={props.disabled}
        onClick={() => setShown(!shown)}
      >
        <Icon name={shown ? 'eyeOff' : 'eye'} />
      </button>
    </div>
  );
}

export function SearchField({
  label,
  value,
  onValue,
  ...props
}: Omit<InputProps, 'type' | 'value' | 'onChange'> & {
  label: string;
  value: string;
  onValue: (value: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const generated = useId();
  const id = props.id ?? generated;
  return (
    <div className={`${styles.withAction} ${styles.search}`}>
      <label className={styles.srOnly} htmlFor={id}>
        {label}
      </label>
      <span className={styles.searchIcon}>
        <Icon name="search" />
      </span>
      <TextField
        {...props}
        id={id}
        ref={ref}
        type="search"
        value={value}
        onChange={(event) => onValue(event.target.value)}
      />
      {value && (
        <button
          type="button"
          className={styles.fieldAction}
          aria-label="Xóa từ khóa"
          disabled={props.disabled}
          onClick={() => {
            onValue('');
            ref.current?.focus();
          }}
        >
          <Icon name="close" />
        </button>
      )}
    </div>
  );
}

export function Select({ children, className = '', ...props }: ComponentPropsWithRef<'select'>) {
  return (
    <div className={styles.select}>
      <select {...props} className={`${styles.field} ${className}`}>
        {children}
      </select>
      <span className={styles.chevron}>
        <Icon name="chevron" />
      </span>
    </div>
  );
}

export function Checkbox({
  label,
  switchControl = false,
  className = '',
  ...props
}: Omit<InputProps, 'type'> & {
  label: string;
  switchControl?: boolean;
}) {
  const generated = useId();
  const id = props.id ?? generated;
  return (
    <label className={`${styles.choice} ${className}`} htmlFor={id}>
      <input
        {...props}
        id={id}
        type="checkbox"
        role={switchControl ? 'switch' : undefined}
        className={switchControl ? styles.switch : styles.checkbox}
      />
      <span>{label}</span>
    </label>
  );
}

export function Switch(props: Omit<ComponentPropsWithRef<typeof Checkbox>, 'switchControl'>) {
  return <Checkbox {...props} switchControl />;
}

export function FileField({
  onFiles,
  ...props
}: Omit<InputProps, 'type' | 'onChange'> & {
  onFiles: (files: File[]) => void;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <label
      className={styles.dropzone}
      data-dragging={dragging || undefined}
      onDragOver={(event) => {
        event.preventDefault();
        if (!props.disabled) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!props.disabled) onFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <input
        {...props}
        type="file"
        className={styles.srOnly}
        onChange={(event) => {
          onFiles(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = '';
        }}
      />
      <Icon name="upload" />
      <span aria-hidden="true">Chọn hoặc thả ảnh vào đây</span>
    </label>
  );
}
