import { ApiError } from '../../lib/api';
import { ActionLink, Button, ErrorState } from '../../components/ui';
import { LotStamp } from '../../components/design';
import lotStyles from './lot.module.css';

export function TraceError({ error, retry }: { error: Error; retry: () => void }) {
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
  return (
    <div className={lotStyles.traceError} role="alert" data-theme="dark">
      <LotStamp size="lg" crossed />
      <h1>{title}</h1>
      <p>{error.message}</p>
      <p>
        {error.details.code === 'BATCH_NOT_FOUND'
          ? 'Kiểm tra ký tự trên tem hoặc nhập lại mã.'
          : error.details.code === 'BATCH_NOT_PUBLISHED'
            ? 'Liên hệ nhà vườn để biết khi nào nhật ký được mở công khai.'
            : 'Nội dung của lô này không còn được công khai. Liên hệ Ban quản lý làng hoa để biết thêm.'}
      </p>
      <ActionLink to="/tra-cuu">Tra cứu mã khác</ActionLink>
      <Button tone="quiet" onClick={retry}>
        Kiểm tra lại
      </Button>
    </div>
  );
}
