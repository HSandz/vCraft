import type { ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { ActionLink, Button } from '../../components/ui';
import { canBuyFrom, useSession } from '../auth/api';
import { inboxRoles, openThread, type ThreadContext } from './api';

export function ThreadAction({
  context,
  label = 'Nhắn tin với nhà vườn',
  ariaLabel,
}: {
  context: ThreadContext;
  label?: ReactNode;
  /** Tên đầy đủ khi chữ trên nút được rút gọn (ví dụ trong bảng, mỗi dòng một nút). */
  ariaLabel?: string;
}) {
  const user = useSession().data?.user;
  const navigate = useNavigate();
  const open = useMutation({
    mutationFn: () => openThread(context),
    onSuccess: (thread) => navigate('/hop-thu/' + thread.id),
  });
  if (!user) {
    return (
      <ActionLink
        tone="secondary"
        to={'/dang-nhap?tiep-tuc=' + encodeURIComponent(location.pathname + location.search)}
      >
        {label}
      </ActionLink>
    );
  }
  if (
    user.status !== 'active' ||
    !inboxRoles.some((role) => role === user.role) ||
    (context.contextType === 'farm_inquiry' &&
      (user.role !== 'member' || !canBuyFrom(user, context.artisanId ?? context.contextId)))
  )
    return null;
  return (
    <>
      <Button
        type="button"
        tone="secondary"
        disabled={open.isPending}
        aria-label={ariaLabel}
        onClick={() => open.mutate()}
      >
        {open.isPending ? 'Đang mở hội thoại…' : label}
      </Button>
      {open.error && <p role="alert">{open.error.message}</p>}
    </>
  );
}
