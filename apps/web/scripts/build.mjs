import { build } from 'vite';

// .env chung dành cho API có NODE_ENV=development. Đặt trước khi Vite đọc config
// để bản bàn giao luôn dùng React production, không nhúng runtime phát triển.
process.env.NODE_ENV = 'production';
await build();
