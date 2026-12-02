import type { MouseEvent } from 'react';

/**
 * Dùng cùng `closedby="any"` trên `<dialog>`. Safari chưa hỗ trợ thuộc tính này nên bấm đúng vào lớp
 * nền (ngoài khung hộp thoại) cũng đóng hộp thoại.
 */
export function dismissOnBackdrop(event: MouseEvent<HTMLDialogElement>) {
  const dialog = event.currentTarget;
  if ('closedBy' in HTMLDialogElement.prototype || event.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  const inside =
    event.clientX >= box.left &&
    event.clientX <= box.right &&
    event.clientY >= box.top &&
    event.clientY <= box.bottom;
  if (!inside) dialog.close();
}
