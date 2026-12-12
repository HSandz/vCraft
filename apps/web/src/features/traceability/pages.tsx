import { BrandImage } from '../../components/brand-image';
import { TextField } from '../../components/controls';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useState } from 'react';
import { date } from '../../lib/format';
import { ActionLink, Button, Empty, Loading, LotStamp, Photo } from '../../components/ui';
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
    <div className={styles.lookupLayout}>
      <figure className={styles.bundle}>
        <BrandImage
          name="day-0800-bundling"
          alt="Đóng bó hoa tại vườn (Ảnh minh họa AI)"
          sizes="50vw"
        />
        <figcaption>
          Từ bó hoa về tận luống<small>Ảnh minh họa AI</small>
        </figcaption>
      </figure>
      <div className={styles.lookup}>
        <title>Tra cứu lô hoa · vBloom</title>
        <PageIntro title="Tra cứu mã lô">Mã nằm trên tem giấy buộc ở bó hoa.</PageIntro>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const code = String(new FormData(event.currentTarget).get('code')).trim().toUpperCase();
            if (!/^TT-(?:\d{4}-\d{4,}|DEMO-[A-Z0-9-]+-\d{4,})$/.test(code)) {
              setError('Kiểm tra lại mã trên tem. Mã có dạng TT-2611-0001.');
              return;
            }
            navigate(`/lo/${encodeURIComponent(code)}`);
          }}
        >
          <svg className={styles.stem} viewBox="0 0 190 56" aria-hidden="true">
            <path
              d="M3 8c59 21 129 14 184-6M94 56c4-15 2-30-2-38m0 0c-21-22-28 6 0 0 29 1 15-24 0 0Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </svg>
          <LotStamp size="lg">
            <label htmlFor="code">Mã lô hoa</label>
            <TextField
              id="code"
              name="code"
              placeholder="TT-2611-0001"
              autoCapitalize="characters"
              autoComplete="off"
              maxLength={40}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'code-error code-hint' : 'code-hint'}
              onChange={() => setError('')}
              required
            />
          </LotStamp>
          <p className={styles.tip} id="code-hint">
            Mã gồm năm và tháng tạo lô, theo sau là bốn chữ số.
          </p>
          {error && (
            <p role="alert" id="code-error" className={styles.lookupError}>
              {error}
            </p>
          )}
          <Button>Tra cứu lô hoa</Button>
        </form>
      </div>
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
          <ol className={styles.dayStrip} aria-label="Các ngày ghi nhật ký" tabIndex={0}>
            {trace.milestones.map((milestone) => (
              <li key={milestone.id}>{dayLabel(dayNumber(trace.startDate, milestone.doneOn))}</li>
            ))}
          </ol>
          <h3>Mốc gần nhất</h3>
          <ol className={styles.recent} data-count={recent.length}>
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
