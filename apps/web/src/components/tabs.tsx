import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { useActiveInView } from '../lib/use-active-in-view';
import styles from './tabs.module.css';

export interface Tab<K extends string> {
  id: K;
  label: string;
  /** Số việc đang chờ trong tab. */
  count?: number;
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
  const strip = useActiveInView<HTMLDivElement>(selected);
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
      <div ref={strip} className={styles.list} role="tablist" aria-label={label}>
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
            {tab.label}
            {tab.count !== undefined && <span className={styles.count}>{tab.count}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-labelledby={`${base}-${selected}`} tabIndex={0}>
        {children}
      </div>
    </div>
  );
}
