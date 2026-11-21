import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Button } from '../../components/ui';
import { apiFetch, ApiError } from '../../lib/api';
import { dateTime, safeReturn } from '../../lib/format';
import { useSession } from '../auth/api';
import { Protected } from '../auth/pages';
import { QueryContent, Workspace } from '../workspace/layout';
import style from '../workspace/workspace.module.css';
import { notificationsKey, useNotifications } from './api';

export function NotificationsPage() {
  return (
    <Protected>
      <Inbox />
    </Protected>
  );
}

function Inbox() {
  const user = useSession().data?.user;
  const query = useNotifications(user?.id);
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: notificationsKey });
  const write = useMutation({
    mutationFn: (id: string | null) =>
      apiFetch('/api/notifications/read', {
        method: 'POST',
        body: JSON.stringify(id ? { ids: [id] } : {}),
      }),
    onSuccess: refresh,
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) return refresh();
    },
  });
  return (
    <Workspace title="Thông báo">
      <div className={style.panel}>
        {write.isError && <p role="alert">{write.error.message}</p>}
        <QueryContent
          query={query}
          empty={(data) => !data.items.length}
          emptyTitle="Chưa có thông báo"
          next="Thông báo về hồ sơ, báo giá và đơn hàng sẽ xuất hiện tại đây."
        >
          {(data) => (
            <>
              <div className={style.actions}>
                <p>{data.unread} chưa đọc</p>
                <Button
                  tone="quiet"
                  disabled={!data.unread || write.isPending}
                  onClick={() => write.mutate(null)}
                >
                  {write.isPending ? 'Đang lưu…' : 'Đánh dấu tất cả đã đọc'}
                </Button>
              </div>
              <ul className={style.list}>
                {data.items.map((notice) => (
                  <li key={notice.id}>
                    <p>
                      <strong>{notice.title}</strong>
                    </p>
                    <p className={style.meta}>
                      {dateTime(notice.createdAt)}
                      {notice.read ? '' : ' · Chưa đọc'}
                    </p>
                    {notice.body && <p>{notice.body}</p>}
                    <div className={style.actions}>
                      {notice.link && <Link to={safeReturn(notice.link)}>Mở nội dung</Link>}
                      {!notice.read && (
                        <Button
                          tone="quiet"
                          disabled={write.isPending}
                          onClick={() => write.mutate(notice.id)}
                        >
                          Đánh dấu đã đọc
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </QueryContent>
      </div>
    </Workspace>
  );
}
