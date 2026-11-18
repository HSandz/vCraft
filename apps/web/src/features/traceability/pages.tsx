import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useState } from 'react';
import { date } from '../../lib/format';
import { ActionLink, Button, Empty, Field, Loading, Photo } from '../../components/ui';
import { getTrace } from './api';
import { PageIntro } from '../catalog/components';
import { lotPhase } from './lot-phase';
import { dayLabel, dayNumber } from './timeline';
import styles from './trace.module.css';
import { TraceError } from './trace-error';

export function LookupPage() {
  const [error, setError] = useState('');
  const navigate = useNavigate();
  return (
    <div className={styles.lookup}>
      <PageIntro title="Theo dấu một lứa hoa">
        Nhập mã in trên tem để đọc câu chuyện và nhật ký của đúng lô hoa bạn đang cầm.
      </PageIntro>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const code = String(new FormData(event.currentTarget).get('code')).trim().toUpperCase();
          if (!/^TT-\d{4}-\d{4,}$/.test(code)) {
            setError('Mã lô có dạng TT-2611-0001. Kiểm tra lại mã trên tem.');
            return;
          }
          navigate(`/lo/${encodeURIComponent(code)}`);
        }}
      >
        <Field
          name="code"
          label="Mã lô hoa"
          hint="Ví dụ: TT-2611-0001. Không cần quét QR nếu bạn đã có mã."
          error={error ? [error] : undefined}
        >
          <input
            id="code"
            name="code"
            placeholder="TT-2611-0001"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={40}
            required
          />
        </Field>
        <Button>Tra cứu lô hoa</Button>
      </form>
      <p className={styles.tip}>Các bó hoa thuộc cùng một lứa dùng chung mã lô và nhật ký.</p>
    </div>
  );
}
export { TracePage } from './lot-page';
export function BatchJournal({ code }: { code: string }) {
  const query = useQuery({
    queryKey: ['trace', code],
    queryFn: ({ signal }) => getTrace(code, signal),
  });
  if (query.isPending) return <Loading label="Đang tải nhật ký lô đã chọn…" />;
  if (query.isError) return <TraceError error={query.error} retry={() => void query.refetch()} />;
  const trace = query.data;
  const recent = trace.milestones.slice(-3).reverse();
  return (
    <div className={styles.preview}>
      <p className={styles.phase}>{lotPhase(trace)}</p>
      {trace.milestones.length ? (
        <>
          <ol className={styles.dayStrip} aria-label="Các ngày ghi nhật ký">
            {trace.milestones.map((milestone) => (
              <li key={milestone.id}>{dayLabel(dayNumber(trace.startDate, milestone.doneOn))}</li>
            ))}
          </ol>
          <h3>Mốc gần nhất</h3>
          <ol className={styles.recent}>
            {recent.map((milestone) => (
              <li key={milestone.id}>
                {milestone.images[0] && (
                  <div className={styles.previewPhoto}>
                    <Photo media={milestone.images[0]} alt={milestone.stage} />
                  </div>
                )}
                <time dateTime={milestone.doneOn}>{date(milestone.doneOn)}</time>
                <h4>{milestone.stage}</h4>
                {milestone.description && <p>{milestone.description}</p>}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <Empty title="Chưa có mốc nhật ký">Nhà vườn sẽ cập nhật công đoạn tại đây.</Empty>
      )}
      <ActionLink to={`/lo/${trace.code}`}>Xem trọn câu chuyện lứa này</ActionLink>
    </div>
  );
}
