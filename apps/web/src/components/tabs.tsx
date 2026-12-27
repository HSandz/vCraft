import { useId, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { useTabStrip } from '../lib/use-active-in-view';
import styles from './tabs.module.css';

export interface Tab<K extends string> {
  id: K;
  label: string;
  /** Số việc đang chờ trong tab. */
  count?: number;
}

/**
 * Gạch chân trượt dùng chung cho mọi dải tab/liên kết một hàng (kể cả đầu trang và gian hàng).
 * Gắn cùng `useTabStrip` vào phần tử chứa có `position: relative` (hoặc `sticky`).
 */
export function TabIndicator({
  ref,
  className = '',
}: {
  ref: Ref<HTMLSpanElement>;
  className?: string;
}) {
  return (
    <span ref={ref} aria-hidden="true" className={`${styles.indicator} ${className}`.trim()} />
  );
}

/**
 * Giữ sẵn bề rộng của chữ đậm (600) để khi tab chuyển từ `font-weight: 400` sang `600`
 * không làm xê dịch các tab bên cạnh.
 */
export function TabLabel({ children, className = '' }: { children: string; className?: string }) {
  return (
    <span className={`${styles.label} ${className}`.trim()} data-label={children}>
      {children}
    </span>
  );
}

/**
 * Các hàng chờ trong cùng một trang. Chọn bằng bấm/Enter (đổi tab có đổi URL nên phím mũi tên chỉ
 * chuyển tiêu điểm); chỉ tab đang chọn được dựng nội dung.
 */
export function Tabs<K extends string>({
  label,
  tabs,
  selected,
  onSelect,
  children,
}: {
  label: string;
  tabs: Tab<K>[];
  selected: K;
  onSelect: (id: K) => void;
  children: ReactNode;
}) {
  const base = useId();
  const { stripRef, indicatorRef } = useTabStrip<HTMLDivElement>(selected);
  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const total = tabs.length;
    const positions: Record<string, number> = {
      ArrowLeft: (index + total - 1) % total,
      ArrowRight: (index + 1) % total,
      Home: 0,
      End: total - 1,
    };
    const target = positions[event.key];
    if (target === undefined) return;
    event.preventDefault();
    event.currentTarget.parentElement?.querySelectorAll('button')[target]?.focus();
  };
  return (
    <div className={styles.tabs}>
      <div ref={stripRef} className={styles.list} role="tablist" aria-label={label}>
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${base}-${tab.id}`}
            aria-selected={tab.id === selected}
            tabIndex={tab.id === selected ? 0 : -1}
            onKeyDown={(event) => moveFocus(event, index)}
            onClick={() => onSelect(tab.id)}
          >
            <TabLabel>{tab.label}</TabLabel>
            {tab.count !== undefined && <span className={styles.count}>{tab.count}</span>}
          </button>
        ))}
        <TabIndicator ref={indicatorRef} />
      </div>
      <div role="tabpanel" aria-labelledby={`${base}-${selected}`} tabIndex={0}>
        {children}
      </div>
    </div>
  );
}
