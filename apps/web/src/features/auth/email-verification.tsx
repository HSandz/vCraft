import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router';
import { ActionLink, Button, Notice } from '../../components/ui';
import { apiFetch } from '../../lib/api';
import { json } from '../workspace/forms';
import { sessionKey, useSession } from './api';
import { AuthCard } from './pages';

export function EmailVerificationPage() {
  const { hash, search } = useLocation();
  const token =
    new URLSearchParams(hash.slice(1)).get('token') ?? new URLSearchParams(search).get('token');
  const client = useQueryClient();
  const session = useSession();
  const user = session.data?.user;
  const confirm = useMutation({
    mutationFn: () => apiFetch('/api/auth/verify-email/confirm', json('POST', { token })),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: sessionKey });
    },
  });
  const resend = useMutation({
    mutationFn: () => apiFetch('/api/auth/verify-email/resend', json('POST')),
  });
  const verified =
    confirm.isSuccess || Boolean(user?.emailVerifiedAt && user.role === 'member' && !token);
  return (
    <AuthCard icon="mail" tone={verified ? 'success' : 'accent'}>
      <title>Xác minh email · vBloom</title>
      <h1>Xác minh email</h1>
      {verified ? (
        <>
          <Notice tone="success">Email đã được xác minh.</Notice>
          <ActionLink to={user ? '/tai-khoan' : '/dang-nhap'}>
            {user ? 'Về tài khoản' : 'Đăng nhập'}
          </ActionLink>
        </>
      ) : (
        <>
          {token ? (
            <p>Xác nhận để kích hoạt quyền gửi yêu cầu báo giá cho tài khoản đăng ký email này.</p>
          ) : (
            <p>
              Mở hộp thư đăng ký và làm theo liên kết xác minh. Liên kết dùng được một lần trong 24
              giờ.
            </p>
          )}
          {confirm.isError && <Notice tone="error">{confirm.error.message}</Notice>}
          {resend.isError && <Notice tone="error">{resend.error.message}</Notice>}
          {resend.isSuccess && (
            <Notice tone="success">Đã yêu cầu gửi thư mới. Hãy kiểm tra hộp thư.</Notice>
          )}
          {token && (
            <Button busy={confirm.isPending} onClick={() => confirm.mutate()}>
              Xác minh địa chỉ email
            </Button>
          )}
          {user?.role === 'member' && !user.emailVerifiedAt && (
            <Button tone="secondary" busy={resend.isPending} onClick={() => resend.mutate()}>
              Gửi lại thư xác minh
            </Button>
          )}
          {!token && !session.isPending && !user && (
            <ActionLink to="/dang-nhap?tiep-tuc=/xac-minh-email">
              Đăng nhập để gửi lại thư
            </ActionLink>
          )}
        </>
      )}
    </AuthCard>
  );
}
