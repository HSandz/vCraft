import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../..', '');
  return {
    plugins: [react()],
    // Khóa ô nền bản đồ là khóa công khai của trình duyệt; chỉ đúng biến này được đưa vào gói web.
    define: {
      'import.meta.env.VITE_CARTO_BASEMAP_KEY': JSON.stringify(env.VITE_CARTO_BASEMAP_KEY ?? ''),
    },
    // scripts/build.mjs đọc manifest để gợi ý tải trước mã của từng trang (TK-24).
    build: { manifest: true },
    server: {
      host: '127.0.0.1',
      port: Number(env.WEB_PORT || 5173),
      strictPort: true,
      proxy: { '/api': `http://127.0.0.1:${env.PORT || 3000}` },
    },
  };
});
