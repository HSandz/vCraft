import { useState } from 'react';
import { Link } from 'react-router';
import { Button, Notice } from '../../components/ui';
import { post } from '../payments/commercial';
import { useWorkspaceQuery } from '../workspace/data';
import { Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import styles from '../payments/commercial.module.css';

interface FactorStatus {
  enabled: boolean;
  required: boolean;
  verified: boolean;
}
interface Setup {
  secret: string;
  qrImage: string;
}
export const useFactorStatus = () => useWorkspaceQuery<FactorStatus>('/api/auth/2fa');

export function TwoFactor({ inline = false }: { inline?: boolean }) {
  const query = useFactorStatus();
  return (
    <section
      id={inline ? undefined : 'xac-thuc-hai-buoc'}
      className={inline ? styles.stack : workspace.panel}
    >
      {!inline && <h2>Xác thực hai bước</h2>}
      <QueryContent query={query}>
        {(status) => <FactorForm status={status} inline={inline} />}
      </QueryContent>
    </section>
  );
}

function FactorForm({ status, inline }: { status: FactorStatus; inline: boolean }) {
  const [setup, setSetup] = useState<Setup>();
  const [method, setMethod] = useState<'totp' | 'email'>('totp');
  const configure = useWrite(
    (password: string) => post<Setup>('/api/auth/2fa/setup', { password }),
    setSetup,
  );
  const email = useWrite(
    () => post('/api/auth/2fa/email'),
    () => setMethod('email'),
  );
  const action = useWrite(
    ({ code, disable }: { code: string; disable: boolean }) =>
      post(`/api/auth/2fa/${disable ? 'disable' : status.enabled ? 'verify' : 'enable'}`, {
        code,
        method,
      }),
    () => setSetup(undefined),
  );
  if (!status.enabled && !setup && inline)
    return <Link to="/tai-khoan#xac-thuc-hai-buoc">Thiết lập xác thực hai bước</Link>;
  if (inline && status.verified) return <Notice tone="success">Phiên này đã được xác thực.</Notice>;
  return (
    <div className={styles.stack}>
      {status.required && !inline && (
        <p>Vai trò tài chính cần xác thực hai bước để duyệt và chi tiền.</p>
      )}
      {status.verified && <Notice tone="success">Phiên này đã được xác thực trong 10 phút.</Notice>}
      {!status.enabled && !setup && (
        <form
          onSubmit={(event) =>
            configure.submit(event, String(new FormData(event.currentTarget).get('password')))
          }
        >
          <Control
            name="password"
            label="Mật khẩu hiện tại"
            type="password"
            autoComplete="current-password"
            required
          />
          <Feedback error={configure.error} />
          <Button disabled={configure.isPending}>Thiết lập ứng dụng xác thực</Button>
        </form>
      )}
      {setup && !status.enabled && (
        <div className={styles.card}>
          <p>Quét mã QR với ứng dụng xác thực, hoặc nhập khóa sau vào ứng dụng.</p>
          <img className={styles.qr} src={setup.qrImage} alt="Mã QR thiết lập xác thực vBloom" />
          <code>{setup.secret}</code>
        </div>
      )}
      {(setup || status.enabled) && (
        <form
          onSubmit={(event) => {
            const button = (event.nativeEvent as SubmitEvent).submitter;
            action.submit(event, {
              code: String(new FormData(event.currentTarget).get('code')),
              disable: button?.getAttribute('value') === 'disable',
            });
          }}
        >
          <Control
            name="code"
            label={method === 'email' ? 'Mã 6 số trong email' : 'Mã 6 số từ ứng dụng xác thực'}
            autoComplete="one-time-code"
            inputMode="numeric"
            minLength={6}
            maxLength={6}
            required
          />
          <Feedback
            error={action.error}
            success={action.isSuccess ? 'Đã cập nhật xác thực.' : undefined}
          />
          <div className={styles.row}>
            <Button disabled={action.isPending}>
              {status.enabled ? 'Xác thực phiên' : 'Bật xác thực hai bước'}
            </Button>
            {status.enabled && !status.required && !inline && (
              <Button value="disable" tone="quiet" disabled={action.isPending}>
                Tắt xác thực hai bước
              </Button>
            )}
          </div>
        </form>
      )}
      {status.enabled && (
        <div className={styles.row}>
          <Button
            type="button"
            tone="quiet"
            disabled={email.isPending}
            onClick={() => email.mutate()}
          >
            Gửi mã qua email
          </Button>
          {method === 'email' && (
            <Button type="button" tone="quiet" onClick={() => setMethod('totp')}>
              Dùng ứng dụng xác thực
            </Button>
          )}
          <Feedback
            error={email.error}
            success={
              email.isSuccess && method === 'email' ? 'Đã gửi mã, có hiệu lực 5 phút.' : undefined
            }
          />
        </div>
      )}
    </div>
  );
}
