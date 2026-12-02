import { createContext } from 'react';

/** Lời báo kết quả do trang giữ, nên vẫn còn khi nút vừa bấm (hay cả menu) không còn sau thao tác. */
export const AnnounceContext = createContext<null | ((message: string) => void)>(null);
