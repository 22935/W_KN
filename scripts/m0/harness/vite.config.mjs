import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Crepe 传递引入 vue esm-bundler 构建；按 Vue 文档显式定义编译期特性标志，
  // 消除特性标志警告并获得正确的 tree-shaking。
  define: {
    __VUE_OPTIONS_API__: true,
    __VUE_PROD_DEVTOOLS__: false,
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false,
  },
  server: { host: '127.0.0.1', port: 5199, strictPort: true },
});