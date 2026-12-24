import { useState } from 'react';
import { Icon } from '../../components/icons';
import { ActionLink, Button, Notice } from '../../components/ui';
import { notify } from '../../lib/notify';
import { useWorkspaceQuery } from '../workspace/data';
import {
  sendTwoFactorEmail,
  setupTwoFactor,
  submitTwoFactorCode,
  twoFactorPath,
  type TwoFactorSetup as Setup,
  type TwoFactorStatus as FactorStatus,
} from './api';
import { Control, Feedback, useWrite } from '../workspace/forms';
import { QueryContent } from '../workspace/layout';
import workspace from '../workspace/workspace.module.css';
import styles from '../payments/commercial.module.css';

export const useFactorStatus = () => useWorkspaceQuery<FactorStatus>(twoFactorPath);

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
  const configure = useWrite(setupTwoFactor, setSetup);
  const email = useWrite(sendTwoFactorEmail, () => {
    setMethod('email');
    notify.success('Đã gửi mã qua email, có hiệu lực 5 phút.');
  });
  const action = useWrite(
    ({ code, disable }: { code: string; disable: boolean }) =>
      submitTwoFactorCode(disable ? 'disable' : status.enabled ? 'verify' : 'enable', code, method),
    () => {
      setSetup(undefined);
      notify.success('Đã cập nhật xác thực hai bước.');
    },
  );
  if (!status.enabled && !setup && inline)
    return (
      <ActionLink to="/tai-khoan?muc=bao-mat#xac-thuc-hai-buoc" tone="secondary">
        <Icon name="shieldCheck" />
        Thiết lập xác thực hai bước
      </ActionLink>
    );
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
            errors={configure.fields}
            disabled={configure.isPending}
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
            errors={action.fields}
            disabled={action.isPending}
          />
          <Feedback error={action.error} />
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
          <Feedback error={email.error} />
        </div>
      )}
    </div>
  );
}
