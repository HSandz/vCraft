import { ApiError } from '../../lib/api';
import { ActionLink, ErrorState } from '../../components/ui';
import { LotStamp } from '../../components/design';
import lotStyles from './lot.module.css';

export function TraceError({
  error,
  retry,
  page = false,
}: {
  error: Error;
  retry: () => void;
  page?: boolean;
}) {
  if (
    !(error instanceof ApiError) ||
    !['BATCH_NOT_FOUND', 'BATCH_NOT_PUBLISHED', 'BATCH_REVOKED'].includes(error.details.code)
  )
    return <ErrorState error={error} retry={retry} />;
  const title = {
    BATCH_NOT_FOUND: 'Không tìm thấy mã lô',
    BATCH_NOT_PUBLISHED: 'Lô hoa chưa được công bố',
    BATCH_REVOKED: 'Lô hoa đã bị thu hồi',
  }[error.details.code];
  const guidance = {
    BATCH_NOT_FOUND: 'Kiểm tra lại mã trên tem.',
    BATCH_NOT_PUBLISHED: 'Liên hệ nhà vườn để biết khi nào có thể đọc nhật ký.',
    BATCH_REVOKED: error.message,
  }[error.details.code];
  return (
    <div className={lotStyles.traceError} role="alert" data-theme="dark">
      {page && <title>{`${title} · vBloom`}</title>}
      <LotStamp size="lg" crossed />
      <h1>{title}</h1>
      <p>{guidance}</p>
      <ActionLink to="/tra-cuu">Tra cứu mã khác</ActionLink>
    </div>
  );
}
