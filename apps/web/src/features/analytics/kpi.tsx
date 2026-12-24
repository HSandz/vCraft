import type { ReactNode } from 'react';
import { countChange } from './delta';
import styles from './kpi.module.css';

export interface Kpi {
  label: string;
  value: ReactNode;
  change?: ReturnType<typeof countChange>;
  note?: ReactNode;
}

/** Số liệu chính của Bàn điều hành: nhãn nhỏ, con số lớn, không khung riêng cho từng số. */
export function KpiList({ items, layout }: { items: Kpi[]; layout: 'rail' | 'row' }) {
  return (
    <dl className={layout === 'rail' ? styles.rail : styles.row}>
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd>
            <strong>{item.value}</strong>
            {item.change && (
              <span className={item.change.tone === 'up' ? styles.up : styles.down}>
                {item.change.text}
                <span className={styles.srOnly}> so với kỳ trước</span>
              </span>
            )}
            {item.note && <span className={styles.note}>{item.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
