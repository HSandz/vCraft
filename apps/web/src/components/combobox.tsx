import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { fold, matchOptions } from '../lib/text';
import { Field } from './ui';
import { TextField } from './controls';
import styles from './combobox.module.css';

export interface ComboOption {
  /** Giá trị gửi lên API (id hoặc slug), khác chữ hiển thị. */
  value: string;
  label: string;
  detail?: string;
}

const LIMIT = 8;

/**
 * Ô gợi ý theo mẫu combobox ARIA 1.2 (list autocomplete): người dùng gõ, danh sách lọc không phân biệt dấu
 * và hoa thường, chọn bằng bàn phím (↑ ↓ Enter Esc), chuột hoặc chạm. Dùng thay `<datalist>` vì datalist
 * của trình duyệt không khớp "cuc" với "Cúc". Ô nhìn thấy chỉ chứa chữ gõ; giá trị thật (id hoặc slug)
 * nằm trong ô ẩn cùng `name`, rỗng nếu chữ gõ chưa khớp mục nào, nên API không bao giờ nhận chữ gõ tay.
 */
export function Combobox({
  name,
  label,
  options,
  value,
  onValueChange,
  onSearchChange,
  errors,
  hint,
  disabled,
  required,
  status,
  placeholder,
  limit = LIMIT,
  autoComplete = 'off',
}: {
  name: string;
  label: string;
  options: readonly ComboOption[];
  value: string;
  onValueChange: (value: string) => void;
  onSearchChange?: (value: string) => void;
  errors?: Record<string, string[]>;
  hint?: string;
  disabled?: boolean;
  required?: boolean;
  /** Trạng thái tải/lỗi của nguồn gợi ý, hiện dưới ô. */
  status?: ReactNode;
  placeholder?: string;
  /** Số mục tối đa hiển thị trong danh sách thả xuống (mặc định 8). */
  limit?: number;
  autoComplete?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const selected = options.find((option) => option.value === value);
  const [text, setText] = useState(selected?.label ?? '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [typed, setTyped] = useState(false);
  const [touched, setTouched] = useState(false);
  // Chưa gõ gì thì hiện nhãn của giá trị đang chọn (kể cả khi danh sách gợi ý tải sau giá trị mặc định).
  const shownText = typed ? text : (selected?.label ?? text);
  const matches = useMemo(
    () => matchOptions(typed ? text : '', options, limit),
    [limit, options, text, typed],
  );
  const exact = options.find((option) => fold(option.label) === fold(shownText));
  const unresolved = shownText.trim() !== '' && !value;
  const local = unresolved ? 'Chọn một mục trong danh sách gợi ý.' : undefined;
  const shown = [...(errors?.[name] ?? []), ...(touched && local ? [local] : [])];
  useEffect(() => input.current?.setCustomValidity(local ?? ''), [local]);

  const choose = (option: ComboOption) => {
    setText(option.label);
    setTyped(false);
    setOpen(false);
    setActive(-1);
    onValueChange(option.value);
    onSearchChange?.('');
  };
  const listId = id + '-list';
  // Danh sách (listbox) chỉ có trên trang khi đang mở, không bị khóa và có gợi ý. aria-expanded và
  // aria-controls cùng bám theo điều kiện này, để không trỏ tới phần tử không tồn tại.
  const listShown = open && !disabled && matches.length > 0;
  const optionId = (index: number) => `${id}-option-${index}`;
  return (
    <Field name={id} label={label} hint={hint} error={shown.length ? shown : undefined}>
      <div className={styles.combo}>
        <TextField
          id={id}
          ref={input}
          type="text"
          role="combobox"
          aria-expanded={listShown}
          aria-controls={listShown ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={listShown && matches[active] ? optionId(active) : undefined}
          aria-invalid={shown.length > 0}
          aria-describedby={
            [hint && id + '-hint', shown.length && id + '-error', id + '-count']
              .filter(Boolean)
              .join(' ') || undefined
          }
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="done"
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          maxLength={120}
          value={shownText}
          onClick={() => setOpen(true)}
          onInvalid={() => setTouched(true)}
          onChange={(event) => {
            setText(event.target.value);
            onSearchChange?.(event.target.value);
            setTyped(true);
            setOpen(true);
            setActive(-1);
            // Chữ gõ tay không phải giá trị: bỏ giá trị cũ cho tới khi người dùng chọn một gợi ý.
            if (value) onValueChange('');
          }}
          onBlur={() => {
            setTouched(true);
            setOpen(false);
            // Gõ đúng tên (không dấu cũng được) rồi rời ô thì coi như đã chọn.
            if (!value && exact) choose(exact);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              if (!open) {
                setOpen(true);
                return;
              }
              if (matches.length === 0) return;
              const step = event.key === 'ArrowDown' ? 1 : -1;
              setActive((current) => (current + step + matches.length) % matches.length);
            } else if (event.key === 'Enter' && open && active >= 0 && matches[active]) {
              event.preventDefault();
              choose(matches[active]);
            } else if (event.key === 'Enter' && open && !value && exact) {
              event.preventDefault();
              choose(exact);
            } else if (event.key === 'Escape' && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              setActive(-1);
            }
          }}
        />
        <input type="hidden" name={name} value={value} />
        {open && !disabled && (
          <div className={styles.popup}>
            {matches.length ? (
              <ul id={listId} role="listbox" aria-label={label}>
                {matches.map((option, index) => (
                  <li
                    key={option.value}
                    id={optionId(index)}
                    role="option"
                    aria-selected={option.value === value}
                    data-active={index === active || undefined}
                    // Giữ tiêu điểm ở ô nhập để blur không đóng danh sách trước khi nhận lượt chọn.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => choose(option)}
                  >
                    <span>{option.label}</span>
                    {option.detail && <small>{option.detail}</small>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.none}>Không có gợi ý khớp “{text.trim()}”.</p>
            )}
          </div>
        )}
      </div>
      <span id={id + '-count'} className={styles.count} role="status">
        {open
          ? matches.length
            ? `${matches.length} gợi ý. Dùng phím mũi tên lên xuống rồi Enter để chọn.`
            : 'Không có gợi ý khớp.'
          : ''}
      </span>
      {status}
    </Field>
  );
}
