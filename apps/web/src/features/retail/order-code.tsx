import { useState } from 'react';
import { Modal } from '../../components/drawer';
import { Icon } from '../../components/icons';
import { notify } from '../../lib/notify';
import styles from './retail.module.css';

export function retailCodeLabel(code: string) {
  return code.startsWith('BL-') && code.length > 14 ? 'BL-…' + code.slice(-8) : code;
}

/** Mã ngắn chỉ để đọc. Sao chép và đối chiếu luôn dùng đủ mã của API. */
export function CopyOrderCode({ code, showCode = false }: { code: string; showCode?: boolean }) {
  const [manual, setManual] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      notify.copied('mã đơn');
    } catch {
      setManual(true);
    }
  }
  return (
    <>
      <button
        type="button"
        className={styles.copyCode}
        aria-label={'Sao chép mã đơn ' + code}
        title="Sao chép mã đơn"
        onClick={(event) => {
          event.stopPropagation();
          void copy();
        }}
      >
        {showCode && code}
        <Icon name="copy" />
      </button>
      {manual && (
        <Modal open title="Sao chép mã đơn" onClose={() => setManual(false)}>
          <p>Trình duyệt chưa cho phép sao chép tự động. Chọn mã bên dưới để chép thủ công.</p>
          <input
            aria-label="Mã đơn đầy đủ"
            value={code}
            readOnly
            onFocus={(event) => event.currentTarget.select()}
          />
        </Modal>
      )}
    </>
  );
}
