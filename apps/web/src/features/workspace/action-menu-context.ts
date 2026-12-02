import { createContext } from 'react';

export const MenuContext = createContext<null | {
  /** Đóng popover và đưa tiêu điểm về nút mở, để hộp thoại sắp mở tự trả tiêu điểm về đúng nút đó. */
  dismiss: () => void;
}>(null);
