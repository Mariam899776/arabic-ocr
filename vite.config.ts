import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// الـ base لازم يطابق اسم المستودع عشان GitHub Pages يخدم الملفات من تحت مسار فرعي.
export default defineConfig({
  base: '/arabic-ocr/',
  plugins: [react()],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
  },
});
