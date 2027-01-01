import { date } from '../../lib/format';
import type { Period } from './api';
import styles from './pages.module.css';

interface Range {
  from: string;
  to: string;
}
const range = ({ from, to }: Range) => `${date(from)} – ${date(to)}`;

export function PeriodInfo({ data }: { data: Range & { period: Period; previous?: Range } }) {
  return (
    <p className={styles.periodInfo}>
      <strong>{range(data)}</strong>
      {data.period === '12m' && <span>Tháng hiện tại tính đến hôm nay.</span>}
      {data.previous && <span>Kỳ trước {range(data.previous)}</span>}
    </p>
  );
}
