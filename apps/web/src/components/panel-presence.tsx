import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';

/** Chỉ chờ chính lớp đang mờ, không đợi spinner hay chuyển động của các nút bên trong. */
export function afterPanelExit(panel: HTMLElement, remove: () => void) {
  const fade = panel
    .getAnimations()
    .find(
      (animation) =>
        'transitionProperty' in animation && animation.transitionProperty === 'opacity',
    );
  let active = true;
  const finish = () => {
    if (!active || !panel.isConnected) return;
    if (panel instanceof HTMLDialogElement ? !panel.open : !panel.matches(':popover-open'))
      remove();
  };
  if (fade) void fade.finished.then(finish, finish);
  else finish();
  return () => {
    active = false;
  };
}

const FinishExit = createContext<(() => void) | null>(null);

/** Bọc một ngăn dựng có điều kiện. Đóng và trả focus ngay, chỉ giữ hình đến hết pha mờ. */
export function PanelPresence({ children }: { children: ReactNode }) {
  const [frame, setFrame] = useState({ node: children, leaving: false, key: 0 });
  const remove = useCallback(() => {
    setFrame((prev) => (prev.leaving ? { ...prev, node: null, leaving: false } : prev));
  }, []);
  if (children && (frame.leaving || children !== frame.node)) {
    // Mở lại giữa lúc đóng phải tạo biểu mẫu mới, kể cả khi sửa cùng một bản ghi.
    setFrame({ node: children, leaving: false, key: frame.key + Number(frame.leaving) });
  } else if (!children && frame.node && !frame.leaving) {
    setFrame({ ...frame, leaving: true });
  }
  return (
    <FinishExit.Provider key={frame.key} value={frame.leaving ? remove : null}>
      {frame.node}
    </FinishExit.Provider>
  );
}

export function usePanelDialog(open: boolean, close: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const finishExit = useContext(FinishExit);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    if (open && !finishExit) {
      if (!panel.open) panel.showModal();
      // Chỉ cho phép hiển thị sau showModal, để autofocus không lấy mất nút mở trước đó.
      panel.dataset.panelPresent = '';
    } else if (panel.hasAttribute('data-panel-present')) {
      if (panel.open) panel.close();
      return afterPanelExit(panel, () => {
        delete panel.dataset.panelPresent;
        finishExit?.();
      });
    }
  }, [open, finishExit]);
  const onClose = (event: SyntheticEvent<HTMLDialogElement>) => {
    // Sự kiện của hộp xác nhận lồng trong ngăn cũng nổi lên theo cây React.
    if (event.target === event.currentTarget && !event.currentTarget.open && open && !finishExit)
      close();
  };
  return { ref, onClose, inert: !open || !!finishExit };
}
