import { useId, useRef, useState, useEffect, type RefObject } from 'react';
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

/**
 * Ô chọn tệp có chữ tiếng Việt. Vẫn là `<input type="file">` gốc (bàn phím, `FormData`, kiểm tra của
 * trình duyệt), chỉ ẩn bằng cách thị giác để không hiện chữ "Choose Files / No file chosen" của trình duyệt.
 * Nút và dòng trạng thái do component vẽ; dòng trạng thái được gắn `aria-describedby` cho đọc màn hình.
 */
export function FilePicker({
  onChange,
  buttonLabel = 'Chọn ảnh',
  emptyLabel = 'Chưa chọn ảnh nào',
  cameraCapture = false,
  inputRef,
  ...props
}: Omit<InputProps, 'type' | 'ref'> & {
  buttonLabel?: string;
  emptyLabel?: string;
  /** Bật nút "Chụp ảnh" mở camera trực tiếp trên điện thoại (capture="environment"). */
  cameraCapture?: boolean;
  /** Khi cần xóa lựa chọn sau khi gửi: `inputRef.current.form.reset()` cũng xóa tên tệp đang hiện. */
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const own = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const input = inputRef ?? own;
  const status = useId();
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const clear = () => setNames([]);
    form.addEventListener('reset', clear);
    return () => form.removeEventListener('reset', clear);
  }, [input]);

  const appendCapturedFiles = (captured: FileList | null) => {
    if (!captured?.length || !input.current) return;
    const transfer = new DataTransfer();
    if (props.multiple) {
      for (const existing of input.current.files ?? []) transfer.items.add(existing);
    }
    for (const file of captured) transfer.items.add(file);
    input.current.files = transfer.files;
    input.current.dispatchEvent(new Event('change', { bubbles: true }));
  };

  return (
    <span className={styles.picker} data-picker data-disabled={props.disabled || undefined}>
      <input
        {...props}
        ref={input}
        type="file"
        className={styles.srOnly}
        aria-describedby={[props['aria-describedby'], status].filter(Boolean).join(' ')}
        onChange={(event) => {
          setNames(Array.from(event.currentTarget.files ?? [], (file) => file.name));
          onChange?.(event);
        }}
      />
      <span
        className={styles.pickerButton}
        data-picker-button
        aria-hidden="true"
        onClick={() => !props.disabled && input.current?.click()}
      >
        {buttonLabel}
      </span>
      {cameraCapture && (
        <>
          <input
            ref={cameraInput}
            type="file"
            accept="image/*"
            capture="environment"
            disabled={props.disabled}
            tabIndex={-1}
            aria-hidden="true"
            className={styles.srOnly}
            onChange={(event) => {
              appendCapturedFiles(event.currentTarget.files);
              event.currentTarget.value = '';
            }}
          />
          <button
            type="button"
            className={styles.cameraButton}
            disabled={props.disabled}
            onClick={() => cameraInput.current?.click()}
          >
            <Icon name="camera" />
            <span>Chụp ảnh</span>
          </button>
        </>
      )}
      <span id={status} className={styles.pickerStatus} data-picker-status>
        {names.length === 0
          ? emptyLabel
          : names.length === 1
            ? names[0]
            : `Đã chọn ${names.length} ảnh: ${names.join(', ')}`}
      </span>
    </span>
  );
}
